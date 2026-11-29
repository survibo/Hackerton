// 추가 조건 구조화: 수집된 공고의 추가 조건 문장을 회사 사실에 연결해 data/requirement-rules.json에 저장한다.
// 이미 분류한 문장은 건너뛰므로 다시 실행해도 새 문장만 호출한다.
// 실행: npm run structure
import { readFile, writeFile } from 'node:fs/promises';
import { requirementKey } from '../src/domain/requirements.js';
import { guardByTitle } from '../src/extract/titleGuard.js';
import { llmUsage } from '../src/extract/llmClient.js';
import { isTrustworthyRule, structureRequirements } from '../src/extract/requirementStructurer.js';

const NOTICE_FILES = ['notices.json', 'bizinfo-notices.json', 'board-notices.json'];
const BATCH_SIZE = 80;
const CONCURRENCY = 3;
const dataFile = (name) => new URL(`../data/${name}`, import.meta.url);
const readJson = async (url, fallback) => { try { return JSON.parse(await readFile(url, 'utf8')); } catch { return fallback; } };

// 분류 결과는 두 파일로 나눈다. rules: 서버가 읽는 연결 규칙.  seen: 분류를 마친 문장(연결되지 않은 것 포함).
const rulesFile = dataFile('requirement-rules.json');
const seenFile = dataFile('requirement-seen.json');
// 검증 기준이 바뀌었을 수 있으니 저장된 규칙도 다시 거른다.
const rules = Object.fromEntries(Object.entries(await readJson(rulesFile, {})).filter(([key, rule]) => isTrustworthyRule(key, rule)));
const seen = new Set(await readJson(seenFile, []));

const sentences = new Map(); // 키 → 원문
for (const file of NOTICE_FILES) {
  for (const notice of await readJson(dataFile(file), [])) {
    for (const sentence of guardByTitle(notice).conditions?.extraRequirements ?? []) {
      const key = requirementKey(sentence);
      if (!seen.has(key)) sentences.set(key, sentence);
    }
  }
}

const pending = [...sentences];
const batches = Array.from({ length: Math.ceil(pending.length / BATCH_SIZE) }, (_, i) => pending.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE));
console.log(`새 문장 ${pending.length}개 → 호출 ${batches.length}회`);

let failed = 0;
let next = 0;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (next < batches.length) {
    const batch = batches[next++];
    try {
      const results = await structureRequirements(batch.map(([, sentence]) => sentence));
      batch.forEach(([key], index) => {
        seen.add(key);
        if (results[index]) rules[key] = results[index];
      });
    } catch (error) {
      failed += 1;
      console.error(`묶음 실패 (다음 실행에서 다시 시도): ${error.message}`);
    }
  }
}));

await writeFile(rulesFile, JSON.stringify(rules, null, 1));
await writeFile(seenFile, JSON.stringify([...seen]));
console.log(`연결된 문장 ${Object.keys(rules).length}개 / 분류한 문장 ${seen.size}개, 실패한 묶음 ${failed}개`);
console.log('LLM 사용량', llmUsage());
