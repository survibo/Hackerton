// 공고 원문(자유 서술) → 판정에 쓸 조건 JSON + 근거 문장.
import { extractStructured } from './llmClient.js';
import { EXTRACTION_SCHEMA, sanitizeExtraction } from './schema.js';
import { verifyExtraction } from './verify.js';

const MAX_TEXT_LENGTH = 4000;

const SYSTEM = `너는 한국의 창업 지원사업 공고에서 신청 자격과 지원 금액을 추출한다.
- 본문에 적힌 내용만 쓴다. 추측하지 않는다. 판단할 수 없는 항목은 null로 둔다.
- 근거(evidence)는 본문 문장을 그대로 옮긴다.
- 금액은 원 단위 정수로 쓴다. 예: "최대 1억원" → 100000000, "5천만원" → 50000000.`;

/**
 * @param {string} text 공고 원문
 * @param {string} today 상대 날짜 해석을 위한 오늘 날짜 YYYY-MM-DD
 */
export async function extractConditions(text, today) {
  const raw = await extractStructured({
    system: SYSTEM,
    user: `오늘 날짜: ${today}\n\n<공고>\n${text.slice(0, MAX_TEXT_LENGTH)}\n</공고>`,
    toolName: 'record_notice',
    inputSchema: EXTRACTION_SCHEMA,
  });
  return verifyExtraction(sanitizeExtraction(raw), text);
}
