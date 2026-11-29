// 사전 수집: K-Startup 공고를 받아 조건을 추출하고 data/notices.json에 저장한다.
// 이미 추출한 공고는 다시 호출하지 않는다.
// 실행: npm run collect -- [며칠 전까지, 기본 30] [전체 분류를 수집할 기간, 기본은 앞의 값]
// 예: npm run collect -- 335 90 → 최근 90일은 전부, 그 이전은 자금성 분류만
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fetchNoticesSince, isFundingCategory } from '../src/sources/kstartup.js';
import { EXTRACTION_VERSION } from '../src/extract/schema.js';
import { extractConditions } from '../src/extract/extractor.js';
import { applyExtraction } from '../src/extract/merge.js';
import { WINDOW_DAYS } from '../src/domain/report.js';

const OUTPUT = new URL('../data/notices.json', import.meta.url);
const CONCURRENCY = 6;
const MIN_INTERVAL_MS = 650; // 게이트웨이 한도(분당 120회) 아래로 유지
const RETRY_WAIT_MS = 20_000;
const MAX_ATTEMPTS = 4;
const SAVE_EVERY = 100;
const lookbackDays = Number(process.argv[2] ?? WINDOW_DAYS);
const allCategoryDays = Number(process.argv[3] ?? lookbackDays);

const isoDaysAgo = (days) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const today = new Date().toISOString().slice(0, 10);

async function loadExisting() {
  try {
    return new Map(JSON.parse(await readFile(OUTPUT, 'utf8')).map((n) => [n.id, n]));
  } catch {
    return new Map();
  }
}

async function mapConcurrently(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index], index);
    }
  }));
  return results;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 호출 시작 시각을 MIN_INTERVAL_MS 간격으로 줄 세운다.
let nextSlot = 0;
async function paced(task) {
  const wait = Math.max(0, nextSlot - Date.now());
  nextSlot = Math.max(Date.now(), nextSlot) + MIN_INTERVAL_MS;
  await sleep(wait);
  return task();
}

async function extractWithRetry(notice) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await paced(() => extractConditions(notice.text, today));
    } catch (error) {
      if (attempt >= MAX_ATTEMPTS || !error.message.includes('429')) throw error;
      await sleep(RETRY_WAIT_MS);
    }
  }
}

const withoutText = ({ text, ...rest }) => rest;
async function save(list) {
  await mkdir(new URL('../data/', import.meta.url), { recursive: true });
  await writeFile(OUTPUT, JSON.stringify(list.filter(Boolean).map(withoutText), null, 1));
}

const existing = await loadExisting();
const allCategorySince = isoDaysAgo(allCategoryDays);
const fetched = (await fetchNoticesSince(isoDaysAgo(lookbackDays)))
  .filter((notice) => notice.applyEnd >= allCategorySince || isFundingCategory(notice));
console.log(`K-Startup 공고 ${fetched.length}건 수신 (기존 추출 ${existing.size}건)`);

let failures = 0;
let done = 0;
const isCurrent = (notice) => notice?.extractionVersion === EXTRACTION_VERSION;
const results = fetched.map((notice) => (isCurrent(existing.get(notice.id)) ? existing.get(notice.id) : null));
// 자금성 분류를 먼저 처리해서, 수집 도중에도 리포트의 금액이 먼저 채워지게 한다.
const pending = fetched.map((notice, index) => ({ notice, index }))
  .filter(({ index }) => !results[index])
  .sort((a, b) => isFundingCategory(b.notice) - isFundingCategory(a.notice));
console.log(`추출 대상 ${pending.length}건 (자금성 분류 ${pending.filter(({ notice }) => isFundingCategory(notice)).length}건 먼저)`);

await mapConcurrently(pending, CONCURRENCY, async ({ notice, index }) => {
  try {
    results[index] = applyExtraction(notice, await extractWithRetry(notice));
  } catch (error) {
    failures += 1; // 저장하지 않으므로 다음 실행에서 다시 시도한다
    console.warn(`  추출 실패 ${notice.id}: ${error.message}`);
  }
  done += 1;
  if (done % SAVE_EVERY === 0) {
    await save(results);
    console.log(`  ${done}/${pending.length}`);
  }
});

await save(results);
console.log(`저장 ${results.filter(Boolean).length}건, 추출 실패 ${failures}건 → data/notices.json`);
