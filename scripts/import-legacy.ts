// 재작성 전에 JSON 파일로 모아 둔 공고와 추가 조건 규칙을 DB로 옮긴다 (한 번만 실행).
// LLM 추출을 다시 하지 않으려는 것이다. 옮긴 뒤에는 data/ 폴더를 지워도 된다.
//   npm run import:legacy
import { readFile } from 'node:fs/promises';
import { saveNotices, saveRules } from '../server/db.js';
import { isTrustworthyRule } from '../server/extract/requirementStructurer.js';
import { EXTRACTION_VERSION } from '../server/extract/schema.js';
import type { RequirementRule } from '../server/domain/requirements.js';
import type { Notice } from '../shared/types.js';

async function readJson<T>(name: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(new URL(`../data/${name}`, import.meta.url), 'utf8'));
  } catch {
    return fallback;
  }
}

const notices = new Map<string, Notice>();
for (const file of ['notices.json', 'bizinfo-notices.json', 'board-notices.json']) {
  const list = await readJson<any[]>(file, []);
  // 이전 기준으로 추출한 공고는 옮기지 않는다. 수집 스크립트가 새로 추출한다.
  const current = list.filter((notice) => notice.extractionVersion === EXTRACTION_VERSION && notice.title && notice.url);
  for (const notice of current) {
    notices.set(notice.id, {
      id: notice.id,
      source: notice.source,
      title: notice.title,
      org: notice.org ?? null,
      category: notice.category ?? null,
      url: notice.url,
      applyStart: notice.applyStart ?? null,
      applyEnd: notice.applyEnd ?? null,
      conditions: notice.conditions ?? {},
      supportType: notice.supportType ?? null,
      maxAmountKrw: notice.maxAmountKrw ?? null,
      evidence: notice.evidence ?? {},
    });
  }
  console.log(`${file}: ${list.length}건 중 ${current.length}건`);
}
await saveNotices([...notices.values()]);
console.log(`공고 ${notices.size}건 저장`);

const rules = await readJson<Record<string, RequirementRule>>('requirement-rules.json', {});
const seen = await readJson<string[]>('requirement-seen.json', []);
const trusted = (key: string) => (rules[key] && isTrustworthyRule(key, rules[key]) ? rules[key] : null);
await saveRules([...new Set([...seen, ...Object.keys(rules)])].map((key) => ({ key, rule: trusted(key) })));
console.log(`추가 조건 문장 ${seen.length}개 (연결 ${Object.keys(rules).length}개) 저장`);
