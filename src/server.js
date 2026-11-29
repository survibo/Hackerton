// 조립만 한다: 데이터 로드, 라우트 연결, 감시기 시작.
import express from 'express';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildReport, WINDOW_DAYS, WINDOW_OPTIONS } from './domain/report.js';
import { REGIONS, INDUSTRIES } from './extract/schema.js';
import { isLlmConfigured } from './extract/llmClient.js';
import { createNotifier } from './notify/notifier.js';
import { createAlertService } from './alerts/alertService.js';
import { createWatcher } from './watcher/watcher.js';
import { createTestBoard } from './board/testBoard.js';
import { createTargets } from './watcher/targets.js';

const PORT = Number(process.env.PORT ?? 3000);
const dataFile = (name) => fileURLToPath(new URL(`../data/${name}`, import.meta.url));

const DEFAULT_PROFILE = { name: '박준호', region: '서울', yearsInBusiness: 2, industry: 'AI·SW', ceoAge: 34 };

const readJson = async (path, fallback) => {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return fallback;
  }
};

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

// 공고 파일이 바뀌면(수집 스크립트 실행) 다시 읽는다. 쓰는 도중이라 읽기에 실패하면 이전 목록을 유지한다.
const noticeStore = { list: [], mtimeMs: 0 };
async function loadNotices() {
  try {
    const path = dataFile('notices.json');
    const { mtimeMs } = await stat(path);
    if (mtimeMs !== noticeStore.mtimeMs) {
      noticeStore.list = JSON.parse(await readFile(path, 'utf8'));
      noticeStore.mtimeMs = mtimeMs;
    }
  } catch { /* 이전 목록 유지 */ }
  return noticeStore.list;
}
await loadNotices();
let profile = await readJson(dataFile('profile.json'), DEFAULT_PROFILE);

const notifier = createNotifier();
const alerts = createAlertService({ notifier, getProfile: () => profile, getToday: today });
const watcher = createWatcher({
  statePath: dataFile('watch-state.json'),
  onNewPost: alerts.handleNewPost,
  targets: createTargets(PORT),
});

const app = express();
app.use(express.json());
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
app.use('/board', createTestBoard(dataFile('board.json')));

app.get('/api/meta', async (_req, res) => res.json({
  regions: REGIONS,
  industries: INDUSTRIES,
  defaultProfile: DEFAULT_PROFILE,
  noticeCount: (await loadNotices()).length,
  windowOptions: WINDOW_OPTIONS,
  asOf: today(),
  llmConfigured: isLlmConfigured(),
  channels: notifier.channelNames,
}));

app.post('/api/report', async (req, res) => {
  const parsed = parseProfile(req.body);
  if (!parsed) return res.status(400).json({ error: '회사 정보를 확인해 주세요.' });
  profile = parsed; // 이 프로필로 이후 새 공고의 자격을 판정한다
  await writeFile(dataFile('profile.json'), JSON.stringify(profile));
  const windowDays = WINDOW_OPTIONS.includes(Number(req.body.windowDays)) ? Number(req.body.windowDays) : WINDOW_DAYS;
  res.json(buildReport(profile, await loadNotices(), today(), windowDays));
});

app.get('/api/alerts', (_req, res) => res.json({ alerts: alerts.recent(), watching: watcher.status() }));

app.listen(PORT, () => {
  console.log(`놓친 지원금 찾기: http://localhost:${PORT}  (공고 ${noticeStore.list.length}건, 알림 채널: ${notifier.channelNames.join(', ') || '없음'})`);
  watcher.start();
});
