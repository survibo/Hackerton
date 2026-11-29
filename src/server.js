// 조립만 한다: 저장소와 서비스 생성, 라우트 연결, 감시기와 폴러 시작.
import express from 'express';
import { fileURLToPath } from 'node:url';
import { withoutItems, buildReport, redactForFreePlan, WINDOW_DAYS, WINDOW_OPTIONS } from './domain/report.js';
import { REGIONS, INDUSTRIES } from './extract/schema.js';
import { isLlmConfigured } from './extract/llmClient.js';
import { createNotifier } from './notify/notifier.js';
import { createAlertService } from './alerts/alertService.js';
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
const notifier = createNotifier();
const alerts = await createAlertService({ notifier, subscribers, getToday: today, logPath: dataFile('alerts.json') });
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
  defaultProfile: DEFAULT_PROFILE,
  noticeCount: (await allNotices()).length,
  sourceCount: watcher.status().length + 2, // 게시판 + 공식 API 두 곳(K-Startup, 기업마당)
  windowOptions: WINDOW_OPTIONS,
  asOf: today(),
  llmConfigured: isLlmConfigured(),
  supabase: supabaseConfig(), // 브라우저에 내려가도 되는 공개 키만 들어 있다
}));

app.get('/api/me', async (req, res) => {
  const { id, email, profile, ntfyTopic } = await subscriberOf(req);
  res.json({ signedIn: id !== GUEST_ID, email, profile, ntfyTopic });
});

app.post('/api/report', async (req, res) => {
  const profile = parseProfile(req.body);
  if (!profile) return res.status(400).json({ error: '회사 정보를 확인해 주세요.' });

  const subscriber = await subscriberOf(req);
  await subscribers.setProfile(subscriber.id, profile); // 이후 새 공고는 이 프로필로 판정한다

  const windowDays = WINDOW_OPTIONS.includes(Number(req.body.windowDays)) ? Number(req.body.windowDays) : WINDOW_DAYS;
  const report = buildReport(profile, await allNotices(), today(), windowDays);
  // 결제가 없는 시연 단계라 요청의 plan 값을 그대로 믿는다. 결제를 붙이면 구독자의 플랜으로 바꾼다.
  const visible = req.body.plan === 'paid' ? report : redactForFreePlan(report);
  res.json(req.body.view === 'summary' ? withoutItems(visible) : visible);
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
  // 수집 스크립트가 도는 동안에는 LLM 호출 한도를 나눠 쓰므로 KSTARTUP_POLL=off로 끌 수 있다.
  if (process.env.KSTARTUP_POLL !== 'off') kstartupPoller.start();
});
