// 업종 다시 분류: 업종 목록(shared/constants.ts의 INDUSTRIES)을 바꾼 뒤, 이미 저장된 공고의 업종을 새 목록에 맞춘다.
// 공고 본문은 저장하지 않으므로 제목과 저장해 둔 업종 근거 문장으로 분류한다. 특정 업종으로 한정된 공고만 다룬다.
//   npm run reclassify            전부 분류해서 저장
//   npm run reclassify -- --dry   앞의 한 묶음만 분류해 보고 저장하지 않는다
import { ALL_INDUSTRIES, INDUSTRIES, INDUSTRY_HINTS, OTHER_INDUSTRY } from '../shared/constants.js';
import { db } from '../server/db.js';
import { extractStructured, llmUsage } from '../server/extract/llm.js';

const BATCH_SIZE = 25;
const CONCURRENCY = 4;
const dry = process.argv.includes('--dry');

interface Row { id: string; title: string; org: string | null; conditions: { industries?: string[] | null }; evidence: { industry?: string | null } }

const SYSTEM = `너는 한국의 창업 지원사업 공고가 대상으로 삼는 업종을 분류한다.
- 공고마다 제목, 주관기관, 본문에서 인용한 업종 근거 문장, 예전 분류가 주어진다.
- 아래 업종 목록에서 공고가 대상으로 삼는 업종을 모두 고른다. 근거 문장이 가장 믿을 만하다.
- "딥테크", "기술창업", "혁신 기술"처럼 기술 분야 전반이 대상이면 기술 업종(AI·SW, 바이오·헬스케어, 제조·하드웨어, 반도체·로봇, 모빌리티·항공·해양, 에너지·환경)을 모두 고른다.
- 목록의 어느 업종에도 맞지 않는 분야가 있으면 "${OTHER_INDUSTRY}"를 넣는다. 맞는 업종이 있는데 습관적으로 "${OTHER_INDUSTRY}"를 덧붙이지 않는다.
- 근거 문장이 없고 제목으로도 알 수 없으면 예전 분류를 그대로 쓴다.

업종 목록:
${INDUSTRIES.map((industry) => `- ${industry}: ${INDUSTRY_HINTS[industry]}`).join('\n')}`;

const SCHEMA = {
  type: 'object',
  properties: {
    results: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          index: { type: 'integer', description: '공고 번호' },
          industries: { type: 'array', items: { type: 'string', enum: INDUSTRIES } },
        },
        required: ['index', 'industries'],
      },
    },
  },
  required: ['results'],
};

async function loadSpecific(): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from('notices').select('id, title, org, conditions, evidence').order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data as Row[]));
    if (data.length < 1000) break;
  }
  return rows.filter(({ conditions }) => Array.isArray(conditions.industries) && conditions.industries.length > 0 && !conditions.industries.includes(ALL_INDUSTRIES));
}

async function classify(batch: Row[]): Promise<Map<string, string[]>> {
  const user = batch.map((row, index) => [
    `[${index}] ${row.title}`,
    row.org && `주관: ${row.org}`,
    `근거: ${row.evidence?.industry ?? '없음'}`,
    `예전 분류: ${row.conditions.industries!.join(', ')}`,
  ].filter(Boolean).join('\n')).join('\n\n');
  const raw = await extractStructured({ system: SYSTEM, user, toolName: 'record_industries', inputSchema: SCHEMA, timeoutMs: 90_000, maxTokens: 4096 });
  const classified = new Map<string, string[]>();
  for (const result of Array.isArray(raw.results) ? raw.results : []) {
    const row = batch[result?.index];
    const industries = Array.isArray(result?.industries) ? [...new Set<string>(result.industries)].filter((value) => (INDUSTRIES as readonly string[]).includes(value)) : [];
    if (row && industries.length) classified.set(row.id, industries);
  }
  return classified;
}

const rows = await loadSpecific();
const batches = Array.from({ length: Math.ceil(rows.length / BATCH_SIZE) }, (_, i) => rows.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE)).slice(0, dry ? 1 : undefined);
console.log(`특정 업종 공고 ${rows.length}건 → 호출 ${batches.length}회${dry ? ' (저장하지 않음)' : ''}`);

let next = 0;
let changed = 0;
let failed = 0;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (next < batches.length) {
    const batch = batches[next++];
    try {
      const classified = await classify(batch);
      for (const row of batch) {
        const industries = classified.get(row.id);
        const before = row.conditions.industries!;
        if (!industries || (industries.length === before.length && industries.every((value) => before.includes(value)))) continue;
        changed += 1;
        if (dry) {
          console.log(`${row.title.slice(0, 50)}\n  근거: ${(row.evidence?.industry ?? '없음').slice(0, 90)}\n  ${before.join(', ')} → ${industries.join(', ')}`);
          continue;
        }
        const { error } = await db().from('notices').update({ conditions: { ...row.conditions, industries } }).eq('id', row.id);
        if (error) throw new Error(error.message);
      }
    } catch (error) {
      failed += 1;
      console.error(`묶음 실패 (다시 실행하면 이어서 한다): ${error instanceof Error ? error.message : error}`);
    }
  }
}));

console.log(`바뀐 공고 ${changed}건, 실패한 묶음 ${failed}개`);
console.log('LLM 사용량', llmUsage());
