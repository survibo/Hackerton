// HTTP API. 라우트는 요청을 확인하고 domain·db·jobs를 이어 붙이기만 한다.
import { randomBytes } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { APP_NAME, INDUSTRIES, REGIONS, TRACK_STATUS, TRACK_STATUSES, WINDOW_DAYS, WINDOW_OPTIONS } from '../shared/constants.js';
import { normalizeProfile } from '../shared/profile.js';
import type { AlertsResponse, MeResponse, MetaResponse, ReportResponse } from '../shared/types.js';
import {
  countAlertsSince, countNotices, db, ensureSubscriber, listAlerts, listSourceStatus, loadAnswers, loadNotices, loadRules,
  loadTracked, revokePaidOrder, setAnswer, setTracked, updateSubscriber, type Subscriber,
} from './db.js';
import { buildReport, daysBetween, redactForFreePlan, withoutItems, type ResolverFor } from './domain/report.js';
import { createRequirementResolver, requirementKey, sanitizeFacts } from './domain/requirements.js';
import { deadlineEntries, trackedItems, type Tracked } from './domain/tracking.js';
import { parseEvent, verifySignature } from './groble.js';
import { pollBizinfo, pollKstartup, sendReminders, today, watchBoards } from './jobs.js';
import { pushSubscribeUrl, sendPush } from './notify.js';
import { BIZINFO } from './sources/bizinfo.js';
import { BOARD_TARGETS, probeBoard } from './sources/boards.js';
import { KSTARTUP } from './sources/kstartup.js';

const NEW_VISIT_GAP_MS = 30 * 60 * 1000; // 이보다 오래 비웠다가 오면 새 방문으로 본다

// 예전 화면은 업종을 하나(industry)만 보낸다. 열려 있던 탭이 깨지지 않게 받아서 지금 형태로 바꾼다.
const profileSchema = z.preprocess(normalizeProfile, z.object({
  region: z.enum(REGIONS),
  industries: z.array(z.enum(INDUSTRIES)).min(1).max(INDUSTRIES.length),
  yearsInBusiness: z.number().min(-1).max(100),
  ceoAge: z.number().int().min(15).max(100),
}));
const reportSchema = z.object({
  profile: profileSchema,
  facts: z.record(z.string(), z.unknown()).optional(),
  windowDays: z.number().optional(),
  view: z.enum(['summary', 'full']).optional(),
});
const meSchema = z.object({
  profile: profileSchema.optional(),
  facts: z.record(z.string(), z.unknown()).optional(),
  notifyEmail: z.boolean().optional(),
  push: z.boolean().optional(),
});

// 푸시 토픽은 이름을 아는 사람이면 누구나 구독할 수 있어서, 추측할 수 없게 서버가 만든다.
const newPushTopic = () => `grants-${randomBytes(16).toString('hex')}`;
const trackSchema = z.object({ status: z.enum(TRACK_STATUSES).nullable() });
const answerSchema = z.object({ requirement: z.string().trim().min(1).max(200), met: z.boolean().nullable() });

/** 요청 본문을 스키마로 확인한다. 맞지 않으면 null. */
async function bodyOf<T>(c: Context, schema: z.ZodType<T>): Promise<T | null> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  return parsed.success ? parsed.data : null;
}

// 로그인 토큰 확인. Supabase에 물어 사용자 정보를 받고, 같은 토큰은 잠시 기억해 둔다.
const TOKEN_CACHE_MS = 5 * 60 * 1000;
const tokenCache = new Map<string, { user: { id: string; email: string | null }; expiresAt: number }>();

async function subscriberOf(c: Context): Promise<Subscriber | null> {
  const token = c.req.header('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return null;

  let cached = tokenCache.get(token);
  if (!cached || cached.expiresAt < Date.now()) {
    const { data, error } = await db().auth.getUser(token);
    if (error || !data.user) return null;
    cached = { user: { id: data.user.id, email: data.user.email ?? null }, expiresAt: Date.now() + TOKEN_CACHE_MS };
    tokenCache.set(token, cached);
  }
  return ensureSubscriber(cached.user.id, cached.user.email);
}

const loginRequired = (c: Context) => c.json({ error: '로그인이 필요합니다.' }, 401);
const badRequest = (c: Context, message: string) => c.json({ error: message }, 400);

export const app = new Hono().basePath('/api');

app.onError((error, c) => {
  console.error(error);
  return c.json({ error: '서버에서 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.' }, 500);
});

app.get('/meta', async (c) => c.json<MetaResponse>({
  noticeCount: await countNotices(),
  sourceCount: BOARD_TARGETS.length + 2, // 게시판 + 공식 API 두 곳
  asOf: today(),
}));

app.post('/report', async (c) => {
  const body = await bodyOf(c, reportSchema);
  if (!body) return badRequest(c, '회사 정보를 확인해 주세요.');
  const { profile, view } = body;
  const windowDays = WINDOW_OPTIONS.find((days) => days === body.windowDays) ?? WINDOW_DAYS;

  const subscriber = await subscriberOf(c);
  const notices = await loadNotices();
  const asOf = today();

  // 회사 사실로 추가 조건을 해소한다. 로그인한 계정이면 계정의 값과 직접 확인한 결과를 쓰고, 담은 공고를 함께 돌려준다.
  const [rules, answers, tracked] = await Promise.all([
    loadRules(),
    subscriber ? loadAnswers(subscriber.userId) : {} as Awaited<ReturnType<typeof loadAnswers>>,
    subscriber ? loadTracked(subscriber.userId) : {} as Tracked,
  ]);
  const facts = subscriber?.facts ?? sanitizeFacts(body.facts);
  const resolverFor: ResolverFor = (noticeId) => createRequirementResolver({ rules, facts, answers: answers[noticeId] });

  const plan = subscriber?.plan ?? 'free';
  const report = buildReport(profile, notices, asOf, windowDays, resolverFor);
  // 담은 공고는 사용자가 직접 고른 것이라 조회 기간이나 플랜과 무관하게 전부 보여준다.
  const items = trackedItems(profile, notices, tracked, asOf, resolverFor);
  const visible = plan === 'paid' ? report : redactForFreePlan(report);

  return c.json<ReportResponse>({
    ...(view === 'summary' ? withoutItems(visible) : visible),
    plan,
    deadlines: deadlineEntries(report, items),
    tracked: items,
    tracking: Object.fromEntries(Object.entries(tracked).map(([id, { status }]) => [id, status])),
  });
});

app.get('/me', async (c) => {
  const subscriber = await subscriberOf(c);
  if (!subscriber) return loginRequired(c);

  // 방문 기록을 남기고, 지난 방문 뒤에 생긴 일을 센다.
  const now = new Date();
  const isNewVisit = !subscriber.lastVisitAt || now.getTime() - Date.parse(subscriber.lastVisitAt) > NEW_VISIT_GAP_MS;
  const since = isNewVisit ? subscriber.lastVisitAt : subscriber.previousVisitAt;
  await updateSubscriber(subscriber.userId, {
    last_visit_at: now.toISOString(),
    ...(isNewVisit && subscriber.lastVisitAt ? { previous_visit_at: subscriber.lastVisitAt } : {}),
  });

  const [tracked, notices, newAlerts] = await Promise.all([
    loadTracked(subscriber.userId),
    loadNotices(),
    since ? countAlertsSince(subscriber.userId, since) : 0,
  ]);
  const asOf = today();
  const openDeadlines = notices
    .filter((notice) => tracked[notice.id]?.status === TRACK_STATUS.WATCHING)
    .map((notice) => daysBetween(asOf, notice.applyEnd!))
    .filter((daysLeft) => daysLeft >= 0);

  return c.json<MeResponse>({
    email: subscriber.email,
    profile: subscriber.profile,
    facts: subscriber.facts,
    plan: subscriber.plan,
    notifyEmail: subscriber.notifyEmail,
    pushUrl: subscriber.ntfyTopic ? pushSubscribeUrl(subscriber.ntfyTopic) : null,
    activity: {
      since,
      newAlerts,
      trackedCount: Object.keys(tracked).length,
      nextDeadlineDays: openDeadlines.length ? Math.min(...openDeadlines) : null,
    },
  });
});

app.put('/me', async (c) => {
  const subscriber = await subscriberOf(c);
  if (!subscriber) return loginRequired(c);
  const body = await bodyOf(c, meSchema);
  if (!body) return badRequest(c, '입력한 값을 확인해 주세요.');
  if (body.notifyEmail && subscriber.plan !== 'paid') return c.json({ error: '이메일 알림은 유료 플랜에서 쓸 수 있습니다.' }, 403);

  await updateSubscriber(subscriber.userId, {
    ...(body.profile ? { profile: body.profile } : {}),
    ...(body.facts ? { facts: sanitizeFacts(body.facts) } : {}),
    ...(body.notifyEmail !== undefined ? { notify_email: body.notifyEmail } : {}),
    // 켤 때마다 새 토픽을 만든다. 껐다 켜면 예전 구독은 더 받지 못한다.
    ...(body.push !== undefined ? { ntfy_topic: body.push ? newPushTopic() : null } : {}),
  });
  return c.json({ ok: true });
});

app.post('/me/push-test', async (c) => {
  const subscriber = await subscriberOf(c);
  if (!subscriber) return loginRequired(c);
  if (!subscriber.ntfyTopic) return badRequest(c, '푸시 알림을 먼저 켜 주세요.');
  const sent = await sendPush(subscriber.ntfyTopic, APP_NAME, '푸시 알림이 연결됐습니다. 자격이 되는 새 공고와 저장한 공고의 마감을 여기로 알려드립니다.', process.env.APP_URL);
  return sent ? c.json({ ok: true }) : c.json({ error: '알림을 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.' }, 502);
});

// 그로블 결제 웹훅. 결제창 주소에 ?ref=<계정 id>를 붙여 보내면 결제 결과에 그 값이 실려 돌아온다.
// 2xx와 4xx는 그로블이 다시 보내지 않고, 5xx는 다시 보낸다.
app.post('/webhooks/groble', async (c) => {
  const secret = process.env.GROBLE_WEBHOOK_SECRET?.trim();
  if (!secret) return c.json({ error: '웹훅 비밀 값이 설정되지 않았습니다.' }, 503);

  const raw = Buffer.from(await c.req.arrayBuffer()).toString('utf8');
  const signatures = [c.req.header('x-groble-signature'), c.req.header('x-groble-signature-previous')];
  if (!verifySignature(secret, c.req.header('x-groble-timestamp'), raw, signatures)) return c.json({ error: '서명이 맞지 않습니다.' }, 401);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return badRequest(c, '본문을 읽지 못했습니다.');
  }
  const { type, userId, merchantUid, partialRefund } = parseEvent(body);
  // 결제 완료: 참조값의 계정을 유료로 바꾸고 결제 번호를 적어 둔다.
  if (type === 'payment.completed' && userId) {
    await updateSubscriber(userId, { plan: 'paid', paid_order: merchantUid });
    console.log('그로블 웹훅: 유료 적용', { merchantUid });
    return c.json({ ok: true, applied: true });
  }
  // 전액 환불: 그 결제로 유료가 된 계정을 무료로 되돌린다.
  if (type === 'payment.refunded' && merchantUid && !partialRefund) {
    const revoked = await revokePaidOrder(merchantUid);
    console.log('그로블 웹훅: 환불', { merchantUid, revoked });
    return c.json({ ok: true, applied: revoked > 0 });
  }
  // 테스트 발송(참조값이 계정 id가 아님)이나 다루지 않는 이벤트는 받기만 한다.
  console.warn('그로블 웹훅: 적용하지 않음', { type, hasReference: Boolean(userId), merchantUid });
  return c.json({ ok: true, applied: false });
});

app.put('/me/tracked/:noticeId', async (c) => {
  const subscriber = await subscriberOf(c);
  if (!subscriber) return loginRequired(c);
  const body = await bodyOf(c, trackSchema);
  if (!body) return badRequest(c, '상태를 확인해 주세요.');

  const noticeId = c.req.param('noticeId');
  if (body.status !== null && !(await loadNotices()).some((notice) => notice.id === noticeId)) {
    return c.json({ error: '공고를 찾지 못했습니다.' }, 404);
  }
  await setTracked(subscriber.userId, noticeId, body.status);
  return c.json({ ok: true });
});

app.put('/me/answers/:noticeId', async (c) => {
  const subscriber = await subscriberOf(c);
  if (!subscriber) return loginRequired(c);
  const body = await bodyOf(c, answerSchema);
  if (!body) return badRequest(c, '확인 결과를 확인해 주세요.');

  const noticeId = c.req.param('noticeId');
  if (!(await loadNotices()).some((notice) => notice.id === noticeId)) return c.json({ error: '공고를 찾지 못했습니다.' }, 404);
  await setAnswer(subscriber.userId, noticeId, requirementKey(body.requirement), body.met);
  return c.json({ ok: true });
});

app.get('/alerts', async (c) => {
  const subscriber = await subscriberOf(c);
  if (!subscriber) return loginRequired(c);
  const [alerts, sources] = await Promise.all([
    listAlerts(subscriber.userId),
    listSourceStatus([KSTARTUP, BIZINFO, ...BOARD_TARGETS]),
  ]);
  return c.json<AlertsResponse>({ alerts, sources });
});

// 주기 작업. Supabase Cron이 CRON_SECRET을 붙여 호출한다 (supabase/migrations의 cron_jobs).
const JOBS: Record<string, () => Promise<object>> = { kstartup: pollKstartup, bizinfo: pollBizinfo, boards: watchBoards, reminders: sendReminders };

const isCron = (c: Context) => {
  const secret = process.env.CRON_SECRET;
  return Boolean(secret) && c.req.header('authorization') === `Bearer ${secret}`;
};

// 게시판 하나를 운영 서버에서 받아 보기만 한다. 글 목록을 못 찾을 때 원인을 보려고 쓴다.
app.post('/jobs/probe/:board', async (c) => {
  if (!isCron(c)) return c.json({ error: '권한이 없습니다.' }, 401);
  const target = BOARD_TARGETS.find((board) => board.id === c.req.param('board'));
  if (!target) return c.json({ error: '없는 게시판입니다.' }, 404);
  return c.json(await probeBoard(target).catch((error) => ({ error: error instanceof Error ? error.message : String(error) })));
});

app.post('/jobs/:name', async (c) => {
  if (!isCron(c)) return c.json({ error: '권한이 없습니다.' }, 401);
  const job = JOBS[c.req.param('name')];
  if (!job) return c.json({ error: '없는 작업입니다.' }, 404);
  return c.json(await job());
});
