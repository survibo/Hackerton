// 조립만 한다: 저장소와 서비스 생성, 라우트 연결, 감시기와 폴러 시작.
import express from 'express';
import { fileURLToPath } from 'node:url';
import { withoutItems, buildReport, redactForFreePlan, WINDOW_DAYS, WINDOW_OPTIONS } from './domain/report.js';
import { VERDICT } from './domain/eligibility.js';
import { COMPANY_FACTS, createRequirementResolver, requirementKey, sanitizeFacts } from './domain/requirements.js';
import { TRACK_STATUS, TRACK_STATUSES, trackedItems } from './domain/tracking.js';
import { deadlineEntries } from './domain/deadlines.js';
import { readJson } from './storage/jsonFile.js';
import { REGIONS, INDUSTRIES } from './extract/schema.js';
import { isLlmConfigured } from './extract/llmClient.js';
import { createNotifier } from './notify/notifier.js';
import { createAlertService } from './alerts/alertService.js';
import { createReminders } from './alerts/reminders.js';
import { createIntake } from './alerts/intake.js';
import { createWatcher } from './watcher/watcher.js';
import { createTargets } from './watcher/targets.js';
import { createTestBoard } from './board/testBoard.js';
import { createKstartupPoller } from './sources/kstartupPoller.js';
import { fetchLatestNotices } from './sources/kstartup.js';
import { guardByTitle } from './extract/titleGuard.js';
import { createNoticeStore } from './storage/noticeStore.js';
import { createSubscriberStore, GUEST_ID } from './subscribers/subscriberStore.js';
import { bearerToken, supabaseConfig, verifyUser } from './auth/supabaseAuth.js';

const PORT = Number(process.env.PORT ?? 3000);
const KSTARTUP_POLL_MS = 10 * 60 * 1000;
const PREVIEW_POSTS_PER_BOARD = 8; // 처음 등록한 실제 게시판에서 알림 없이 수집·판정하는 최신 글 수
const REMINDER_CHECK_MS = 60 * 60 * 1000;
const NEW_VISIT_GAP_MS = 30 * 60 * 1000; // 이보다 오래 비웠다가 오면 새 방문으로 본다
const dataFile = (name) => fileURLToPath(new URL(`../data/${name}`, import.meta.url));

const DEFAULT_PROFILE = { region: '서울', yearsInBusiness: 2, industry: 'AI·SW', ceoAge: 34 };

const today = () => process.env.REPORT_AS_OF || new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10); // 한국 시간

function parseProfile(body) {
  const profile = {
    region: String(body.region ?? ''),
    industry: String(body.industry ?? ''),
    yearsInBusiness: Number(body.yearsInBusiness),
    ceoAge: Number(body.ceoAge),
  };
  const valid = REGIONS.includes(profile.region) && INDUSTRIES.includes(profile.industry)
    && Number.isFinite(profile.yearsInBusiness) && Number.isFinite(profile.ceoAge);
  return valid ? profile : null;
}

const noticeStore = createNoticeStore(dataFile('notices.json')); //            K-Startup 공식 API 공고
const boardNoticeStore = createNoticeStore(dataFile('board-notices.json')); // 게시판 감시로 모은 공고
const bizinfoNoticeStore = createNoticeStore(dataFile('bizinfo-notices.json')); // 기업마당 공식 API 공고 (접수 중인 것만 제공됨)
const noticeStores = [noticeStore, bizinfoNoticeStore, boardNoticeStore];
// 파일이 바뀌지 않으면 store.load()가 같은 배열을 돌려주므로, 제목 검사 결과를 배열 단위로 기억해 둔다.
const guarded = new WeakMap();
const guardedList = (list) => guarded.get(list) ?? guarded.set(list, list.map(guardByTitle)).get(list);
const allNotices = async () => (await Promise.all(noticeStores.map((store) => store.load()))).flatMap(guardedList);
await allNotices();
const subscribers = await createSubscriberStore(dataFile('subscribers.json'), {
  profile: DEFAULT_PROFILE,
  ntfyTopic: process.env.NTFY_TOPIC || null,
});
// 추가 조건 문장 → 회사 사실 연결 규칙. npm run structure 로 만든다. 없으면 직접 확인한 결과만 쓴다.
const requirementRules = await readJson(dataFile('requirement-rules.json'), {});
/** 구독자의 회사 사실과 공고별 확인 결과로, 공고 id마다 추가 조건 해소 함수를 만든다. */
const resolverFor = (subscriber) => (noticeId) => createRequirementResolver({
  rules: requirementRules,
  facts: subscriber.facts,
  answers: subscriber.answers?.[noticeId],
});

const notifier = createNotifier();
const alerts = await createAlertService({ notifier, subscribers, getToday: today, logPath: dataFile('alerts.json'), resolverFor });
const reminders = createReminders({ subscribers, notifier, getNotices: allNotices, getToday: today });
const remindSoon = () => reminders.run().catch((error) => console.error('재알림 실패:', error.message));
const intake = createIntake({ alerts, kstartupNotices: noticeStore, boardNotices: boardNoticeStore, getToday: today });

const watcher = createWatcher({
  statePath: dataFile('watch-state.json'),
  onNewPost: intake.fromBoardPost,
  targets: createTargets(PORT),
  previewCount: PREVIEW_POSTS_PER_BOARD,
});
const handledNoticeIds = new Set();
const kstartupPoller = createKstartupPoller({
  intervalMs: KSTARTUP_POLL_MS,
  fetchLatest: fetchLatestNotices,
  // 수집 스크립트가 공고 파일을 덮어쓰는 동안에도 같은 공고를 두 번 알리지 않도록 처리한 id를 따로 기억한다.
  isKnown: (id) => noticeStore.has(id) || handledNoticeIds.has(id),
  onNewNotice: async (notice) => {
    handledNoticeIds.add(notice.id);
    await intake.fromKstartupNotice(notice);
  },
});

/** 요청을 보낸 구독자. 로그인했으면 그 사용자, 아니면 체험용 구독자. */
async function subscriberOf(req) {
  const user = await verifyUser(bearerToken(req));
  return user ? subscribers.ensure(user.id, user.email) : subscribers.get(GUEST_ID);
}

const app = express();
app.use(express.json());
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
app.use('/board', createTestBoard(dataFile('board.json')));

app.get('/api/meta', async (_req, res) => res.json({
  regions: REGIONS,
  industries: INDUSTRIES,
  companyFacts: COMPANY_FACTS,
  trackStatuses: TRACK_STATUSES,
  defaultProfile: DEFAULT_PROFILE,
  noticeCount: (await allNotices()).length,
  sourceCount: watcher.status().length + 2, // 게시판 + 공식 API 두 곳(K-Startup, 기업마당)
  windowOptions: WINDOW_OPTIONS,
  asOf: today(),
  llmConfigured: isLlmConfigured(),
  supabase: supabaseConfig(), // 브라우저에 내려가도 되는 공개 키만 들어 있다
}));

/** 로그인한 구독자만 통과시킨다. 계정에 쌓이는 기능(담기, 확인 결과, 회사 사실)에 쓴다. */
async function memberOf(req, res) {
  const subscriber = await subscriberOf(req);
  if (subscriber.id !== GUEST_ID) return subscriber;
  res.status(401).json({ error: '로그인이 필요합니다.' });
  return null;
}

/** 방문 기록을 남기고, 지난 방문 뒤에 생긴 일을 센다. */
async function activityOf(subscriber) {
  const now = Date.now();
  const isNewVisit = !subscriber.lastVisitAt || now - Date.parse(subscriber.lastVisitAt) > NEW_VISIT_GAP_MS;
  const nowIso = new Date(now).toISOString();
  const visited = await subscribers.update(subscriber.id, (current) => ({
    lastVisitAt: nowIso,
    ...(isNewVisit ? { previousVisitAt: current.lastVisitAt ?? current.joinedAt ?? nowIso } : {}),
  }));
  const tracked = trackedItems(visited.profile ?? DEFAULT_PROFILE, await allNotices(), visited.tracked ?? {}, today());
  const waiting = tracked.filter((item) => item.status === TRACK_STATUS.WATCHING && item.daysLeft >= 0);
  return {
    since: visited.previousVisitAt,
    newAlerts: alerts.recentFor(visited.id, 100)
      .filter((alert) => !alert.preview && alert.verdict !== VERDICT.FAIL && alert.at > visited.previousVisitAt).length,
    trackedCount: tracked.length,
    nextDeadlineDays: waiting[0]?.daysLeft ?? null,
  };
}

app.get('/api/me', async (req, res) => {
  const subscriber = await subscriberOf(req);
  const { id, email, profile, ntfyTopic, facts = {} } = subscriber;
  const signedIn = id !== GUEST_ID;
  res.json({ signedIn, email, profile, ntfyTopic, facts, activity: signedIn ? await activityOf(subscriber) : null });
});

app.put('/api/me/facts', async (req, res) => {
  const member = await memberOf(req, res);
  if (!member) return;
  const { facts } = await subscribers.update(member.id, () => ({ facts: sanitizeFacts(req.body.facts) }));
  res.json({ facts });
});

/** 공고 담기·상태 변경. status가 없으면 담은 것을 뺀다. */
app.put('/api/me/tracked/:noticeId', async (req, res) => {
  const member = await memberOf(req, res);
  if (!member) return;
  const { noticeId } = req.params;
  const { status = null } = req.body;
  if (status !== null && !TRACK_STATUSES.includes(status)) return res.status(400).json({ error: '상태를 확인해 주세요.' });
  if (status !== null && !(await allNotices()).some((notice) => notice.id === noticeId)) return res.status(404).json({ error: '공고를 찾지 못했습니다.' });

  await subscribers.update(member.id, ({ tracked = {} }) => {
    const { [noticeId]: previous, ...others } = tracked;
    return { tracked: status === null ? others : { ...others, [noticeId]: { status, savedAt: previous?.savedAt ?? new Date().toISOString() } } };
  });
  remindSoon(); // 마감이 가까운 공고를 담았으면 바로 알린다
  res.json({ ok: true });
});

/** 공고의 추가 조건 하나를 직접 확인한 결과. met이 null이면 확인을 되돌린다. */
app.put('/api/me/answers/:noticeId', async (req, res) => {
  const member = await memberOf(req, res);
  if (!member) return;
  const { noticeId } = req.params;
  const { requirement, met = null } = req.body;
  if (typeof requirement !== 'string' || !requirement.trim() || (met !== null && typeof met !== 'boolean')) {
    return res.status(400).json({ error: '확인 결과를 확인해 주세요.' });
  }
  const key = requirementKey(requirement);
  await subscribers.update(member.id, ({ answers = {} }) => {
    const { [key]: _previous, ...others } = answers[noticeId] ?? {};
    return { answers: { ...answers, [noticeId]: met === null ? others : { ...others, [key]: met } } };
  });
  res.json({ ok: true });
});

app.post('/api/report', async (req, res) => {
  const profile = parseProfile(req.body);
  if (!profile) return res.status(400).json({ error: '회사 정보를 확인해 주세요.' });

  const subscriber = await subscriberOf(req);
  await subscribers.update(subscriber.id, () => ({ profile })); // 이후 새 공고는 이 프로필로 판정한다

  const windowDays = WINDOW_OPTIONS.includes(Number(req.body.windowDays)) ? Number(req.body.windowDays) : WINDOW_DAYS;
  const notices = await allNotices();
  const report = buildReport(profile, notices, today(), windowDays, resolverFor(subscriber));
  // 결제가 없는 시연 단계라 요청의 plan 값을 그대로 믿는다. 결제를 붙이면 구독자의 플랜으로 바꾼다.
  const visible = req.body.plan === 'paid' ? report : redactForFreePlan(report);
  // 담은 공고는 사용자가 직접 고른 것이라 조회 기간이나 플랜과 무관하게 전부 보여준다.
  const tracked = subscriber.tracked ?? {};
  const items = trackedItems(profile, notices, tracked, today(), resolverFor(subscriber));
  if (req.body.view === 'summary') return res.json({ ...withoutItems(visible), deadlines: deadlineEntries(report, items) });

  res.json({
    ...visible,
    tracked: { count: items.length, items },
    tracking: Object.fromEntries(Object.entries(tracked).map(([id, { status }]) => [id, status])),
  });
});

app.get('/api/alerts', async (req, res) => {
  const subscriber = await subscriberOf(req);
  res.json({
    alerts: alerts.recentFor(subscriber.id),
    watching: watcher.status(),
    kstartup: { intervalMs: KSTARTUP_POLL_MS, ...kstartupPoller.status() },
  });
});

app.listen(PORT, () => {
  console.log(`놓친 지원금 찾기: http://localhost:${PORT}  (알림 채널: ${notifier.channelNames.join(', ')})`);
  watcher.start();
  remindSoon();
  setInterval(remindSoon, REMINDER_CHECK_MS).unref();
  // 수집 스크립트가 도는 동안에는 LLM 호출 한도를 나눠 쓰므로 KSTARTUP_POLL=off로 끌 수 있다.
  if (process.env.KSTARTUP_POLL !== 'off') kstartupPoller.start();
});
