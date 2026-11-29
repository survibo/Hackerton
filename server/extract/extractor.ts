// 공고 원문(자유 서술) → 판정에 쓸 조건 + 근거 문장. 출처가 구조화해 준 조건이 있으면 합친다.
import { NATIONWIDE } from '../../shared/constants.js';
import type { Notice } from '../../shared/types.js';
import { extractStructured } from './llm.js';
import { EXTRACTION_SCHEMA, sanitizeExtraction, type Extraction } from './schema.js';

const MAX_TEXT_LENGTH = 4000;

const SYSTEM = `너는 한국의 창업 지원사업 공고에서 신청 자격과 지원 금액을 추출한다.
- 본문에 적힌 내용만 쓴다. 추측하지 않는다. 판단할 수 없는 항목은 null로 둔다.
- 근거(evidence)는 본문 문장을 그대로 옮긴다.
- 금액은 원 단위 정수로 쓴다. 예: "최대 1억원" → 100000000, "5천만원" → 50000000.`;

/** 수집기가 만든, 아직 본문 추출을 거치지 않은 공고. text는 추출에만 쓰고 저장하지 않는다. */
export type RawNotice = Notice & { text: string };

const squash = (text: string | null | undefined) => (text ?? '').replace(/[\s"'“”‘’·ㆍ,.:;()[\]「」『』<>~\-–—*※□○●▶]/g, '');

/** 인용문이 본문에 그대로 있거나, 인용문의 조각 대부분이 본문에 있으면 참. */
export function isQuoted(quote: string | null, text: string): boolean {
  const source = squash(text);
  const target = squash(quote);
  if (!target) return false;
  if (source.includes(target)) return true;
  // 여러 문장을 이어 붙여 인용한 경우: 원래 구분자로 나눈 조각이 대부분 본문에 있어야 한다.
  const pieces = quote!.split(/[/\n|]|\.\s/).map(squash).filter((piece) => piece.length >= 4);
  if (pieces.length === 0) return false;
  return pieces.filter((piece) => source.includes(piece)).length / pieces.length >= 0.7;
}

/** 금액 근거가 본문에 없으면 금액을 버린다. LLM이 지어낸 금액이 합계에 들어가는 것을 막는다. */
export function verifyExtraction(extracted: Extraction, text: string): Extraction {
  if (!extracted.maxAmountKrw || isQuoted(extracted.evidence.amount, text)) return extracted;
  return { ...extracted, maxAmountKrw: null, evidence: { ...extracted.evidence, amount: null } };
}

/** @param today 상대 날짜 해석을 위한 오늘 날짜 YYYY-MM-DD */
export async function extractConditions(text: string, today: string): Promise<Extraction> {
  const raw = await extractStructured({
    system: SYSTEM,
    user: `오늘 날짜: ${today}\n\n<공고>\n${text.slice(0, MAX_TEXT_LENGTH)}\n</공고>`,
    toolName: 'record_notice',
    inputSchema: EXTRACTION_SCHEMA,
  });
  return verifyExtraction(sanitizeExtraction(raw), text);
}

type List = string[] | null | undefined;

// 둘 다 있으면 교집합(더 엄격한 쪽)을 쓴다. 교집합이 비면 추출 오류로 보고 출처 값을 믿는다.
function stricter(fromSource: List, fromText: List): string[] | null {
  if (!fromSource) return fromText ?? null;
  if (!fromText) return fromSource;
  const both = fromSource.filter((value) => fromText.includes(value));
  return both.length ? both : fromSource;
}

// 출처가 "전국"이라고 해도 본문이 특정 지역으로 한정하면 본문을 따른다 (출처의 지역 값이 부정확한 경우가 있다).
function narrowRegions(fromSource: List, fromText: List): string[] | null {
  if (!fromSource) return fromText ?? null;
  if (!fromText || fromText.includes(NATIONWIDE)) return fromSource;
  return fromSource.includes(NATIONWIDE) ? fromText : stricter(fromSource, fromText);
}

/** 출처가 구조화해 준 조건과 LLM이 본문에서 추출한 조건을 합친다. */
export function applyExtraction({ text: _text, ...notice }: RawNotice, extracted: Extraction): Notice {
  const { conditions } = notice;
  return {
    ...notice,
    applyEnd: notice.applyEnd ?? extracted.applyEnd,
    conditions: {
      forStartups: extracted.forStartups,
      regions: narrowRegions(conditions.regions, extracted.regions),
      stages: stricter(conditions.stages, extracted.stages),
      ageBands: stricter(conditions.ageBands, extracted.ageBands),
      industries: extracted.industries,
      extraRequirements: extracted.extraRequirements,
    },
    supportType: extracted.supportType,
    maxAmountKrw: extracted.maxAmountKrw,
    evidence: extracted.evidence,
  };
}

export const MAX_BODY_LENGTH = 8000;

/** 공고 한 건의 본문을 추출해 저장할 수 있는 형태로 만든다. 본문은 나중에 다시 분류할 때 쓰려고 함께 남긴다. */
export async function extractNotice(raw: RawNotice, today: string): Promise<Notice & { body: string }> {
  return { ...applyExtraction(raw, await extractConditions(raw.text, today)), body: raw.text.slice(0, MAX_BODY_LENGTH) };
}
