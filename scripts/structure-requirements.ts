// 추가 조건 구조화: 저장된 공고의 추가 조건 문장을 회사 사실에 연결해 requirement_rules 테이블에 저장한다.
// 이미 분류한 문장은 건너뛰므로 다시 실행해도 새 문장만 호출한다. 공고를 대량으로 수집한 뒤에 실행한다.
//   npm run structure
import { loadNotices, loadSeenRuleKeys, saveRules } from '../server/db.js';
import { requirementKey } from '../server/domain/requirements.js';
import { llmUsage } from '../server/extract/llm.js';
import { structureRequirements } from '../server/extract/requirementStructurer.js';

const BATCH_SIZE = 80;
const CONCURRENCY = 3;

const seen = await loadSeenRuleKeys();
const sentences = new Map<string, string>(); // 키 → 원문
for (const notice of await loadNotices()) {
  for (const sentence of notice.conditions.extraRequirements ?? []) {
    const key = requirementKey(sentence);
    if (!seen.has(key)) sentences.set(key, sentence);
  }
}

const pending = [...sentences];
const batches = Array.from({ length: Math.ceil(pending.length / BATCH_SIZE) }, (_, i) => pending.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE));
console.log(`새 문장 ${pending.length}개 → 호출 ${batches.length}회`);

let next = 0;
let linked = 0;
let failed = 0;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (next < batches.length) {
    const batch = batches[next++];
    try {
      const rules = await structureRequirements(batch.map(([, sentence]) => sentence));
      await saveRules(batch.map(([key], index) => ({ key, rule: rules[index] })));
      linked += rules.filter(Boolean).length;
    } catch (error) {
      failed += 1;
      console.error(`묶음 실패 (다음 실행에서 다시 시도): ${error instanceof Error ? error.message : error}`);
    }
  }
}));

console.log(`새로 연결된 문장 ${linked}개, 실패한 묶음 ${failed}개`);
console.log('LLM 사용량', llmUsage());
