// 수집 공통 절차: 받은 공고 중 아직 추출하지 않은 것만 LLM으로 조건을 추출해 JSON 파일에 저장한다.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { EXTRACTION_VERSION } from '../../src/extract/schema.js';
import { extractConditions } from '../../src/extract/extractor.js';
import { llmUsage } from '../../src/extract/llmClient.js';
import { applyExtraction } from '../../src/extract/merge.js';

const CONCURRENCY = 6;
const MIN_INTERVAL_MS = 650; // 게이트웨이 한도(분당 120회) 아래로 유지
const RETRY_WAIT_MS = 20_000;
const MAX_ATTEMPTS = 4;
const SAVE_EVERY = 100;

export const isoDaysAgo = (days) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const today = new Date().toISOString().slice(0, 10);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function loadExisting(output) {
  try {
    return new Map(JSON.parse(await readFile(output, 'utf8')).map((n) => [n.id, n]));
  } catch {
    return new Map();
  }
}

async function mapConcurrently(items, limit, worker) {
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < items.length) await worker(items[next++]);
  }));
}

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
async function save(output, list) {
  await mkdir(new URL('./', output), { recursive: true });
  await writeFile(output, JSON.stringify(list.filter(Boolean).map(withoutText), null, 1));
}

/**
 * @param {{label: string, fetched: object[], output: URL, isPriority?: (notice) => boolean}} options
 *   isPriority인 공고를 먼저 처리해서, 수집 도중에도 리포트의 금액이 먼저 채워지게 한다.
 */
export async function collect({ label, fetched, output, isPriority = () => false }) {
  const existing = await loadExisting(output);
  console.log(`${label} 공고 ${fetched.length}건 수신 (기존 추출 ${existing.size}건)`);

  const isCurrent = (notice) => notice?.extractionVersion === EXTRACTION_VERSION;
  const results = fetched.map((notice) => (isCurrent(existing.get(notice.id)) ? existing.get(notice.id) : null));
  const pending = fetched.map((notice, index) => ({ notice, index }))
    .filter(({ index }) => !results[index])
    .sort((a, b) => isPriority(b.notice) - isPriority(a.notice));
  console.log(`추출 대상 ${pending.length}건`);

  let failures = 0;
  let done = 0;
  await mapConcurrently(pending, CONCURRENCY, async ({ notice, index }) => {
    try {
      results[index] = applyExtraction(notice, await extractWithRetry(notice));
    } catch (error) {
      failures += 1; // 저장하지 않으므로 다음 실행에서 다시 시도한다
      console.warn(`  추출 실패 ${notice.id}: ${error.message}`);
    }
    done += 1;
    if (done % SAVE_EVERY === 0) {
      await save(output, results);
      console.log(`  ${done}/${pending.length}`);
    }
  });

  await save(output, results);
  console.log(`저장 ${results.filter(Boolean).length}건, 추출 실패 ${failures}건`);
  const { calls, inputTokens, cachedInputTokens, outputTokens } = llmUsage();
  console.log(`LLM 호출 ${calls}회, 입력 ${inputTokens} + 캐시 ${cachedInputTokens}, 출력 ${outputTokens} 토큰`);
}
