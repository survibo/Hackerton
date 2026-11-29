// 대량 수집: 공식 API에서 공고를 받아, 아직 추출하지 않은 것만 LLM으로 조건을 추출해 DB에 저장한다.
// 주기 작업은 한 번에 몇 건만 처리하므로, 처음 채울 때와 추출 기준(EXTRACTION_VERSION)을 올렸을 때 이 스크립트를 쓴다.
//
//   npm run collect -- kstartup [며칠 전 마감까지, 기본 30] [전체 분류를 수집할 기간, 기본은 앞의 값]
//   npm run collect -- bizinfo  [며칠 전 마감까지, 기본 365]
//   예: npm run collect -- kstartup 335 90  → 최근 90일은 전부, 그 이전은 자금성 분류만
import { knownNoticeIds, saveNotices } from '../server/db.js';
import { extractNotice, type RawNotice } from '../server/extract/extractor.js';
import { llmUsage } from '../server/extract/llm.js';
import { today } from '../server/jobs.js';
import * as bizinfo from '../server/sources/bizinfo.js';
import * as kstartup from '../server/sources/kstartup.js';
import type { Notice } from '../shared/types.js';

const CONCURRENCY = 6;
const MIN_INTERVAL_MS = 650; // LLM 게이트웨이 한도(분당 120회) 아래로 유지
const RETRY_WAIT_MS = 20_000;
const MAX_ATTEMPTS = 4;
const SAVE_EVERY = 50;

const isoDaysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchTargets(source: string, args: string[]): Promise<RawNotice[]> {
  if (source === 'kstartup') {
    const lookbackDays = Number(args[0] ?? 30);
    const allCategorySince = isoDaysAgo(Number(args[1] ?? lookbackDays));
    const notices = (await kstartup.fetchNoticesSince(isoDaysAgo(lookbackDays)))
      .filter((notice) => notice.applyEnd! >= allCategorySince || kstartup.isFundingCategory(notice));
    // 자금성 분류를 먼저 처리해서, 수집 도중에도 리포트의 금액이 먼저 채워지게 한다.
    return notices.sort((a, b) => Number(kstartup.isFundingCategory(b)) - Number(kstartup.isFundingCategory(a)));
  }
  if (source === 'bizinfo') return bizinfo.fetchNoticesSince(isoDaysAgo(Number(args[0] ?? 365)));
  throw new Error('출처를 지정해 주세요: kstartup 또는 bizinfo');
}

// 호출 시작 시각을 MIN_INTERVAL_MS 간격으로 줄 세운다.
let nextSlot = 0;
async function paced<T>(task: () => Promise<T>): Promise<T> {
  const wait = Math.max(0, nextSlot - Date.now());
  nextSlot = Math.max(Date.now(), nextSlot) + MIN_INTERVAL_MS;
  await sleep(wait);
  return task();
}

async function extractWithRetry(raw: RawNotice): Promise<Notice> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await paced(() => extractNotice(raw, today()));
    } catch (error) {
      if (attempt >= MAX_ATTEMPTS || !String(error).includes('429')) throw error;
      await sleep(RETRY_WAIT_MS);
    }
  }
}

const [source, ...args] = process.argv.slice(2);
const fetched = await fetchTargets(source, args);
const known = await knownNoticeIds(fetched.map((notice) => notice.id));
const pending = fetched.filter((notice) => !known.has(notice.id));
console.log(`${source} 공고 ${fetched.length}건 수신, 추출 대상 ${pending.length}건`);

let next = 0;
let failures = 0;
let saved = 0;
let buffer: Notice[] = [];
const flush = async () => {
  const batch = buffer;
  buffer = [];
  await saveNotices(batch);
  saved += batch.length;
  console.log(`  ${saved}/${pending.length}`);
};

await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (next < pending.length) {
    const raw = pending[next++];
    try {
      buffer.push(await extractWithRetry(raw));
      if (buffer.length >= SAVE_EVERY) await flush();
    } catch (error) {
      failures += 1; // 저장하지 않으므로 다음 실행에서 다시 시도한다
      console.warn(`  추출 실패 ${raw.id}: ${error instanceof Error ? error.message : error}`);
    }
  }
}));
await flush();

const { calls, inputTokens, cachedInputTokens, outputTokens } = llmUsage();
console.log(`저장 ${saved}건, 추출 실패 ${failures}건`);
console.log(`LLM 호출 ${calls}회, 입력 ${inputTokens} + 캐시 ${cachedInputTokens}, 출력 ${outputTokens} 토큰`);
