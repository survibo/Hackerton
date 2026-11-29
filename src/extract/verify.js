// 추출 결과의 근거 문장이 실제 본문에 있는지 확인한다. LLM이 지어낸 금액이 합계에 들어가는 것을 막는다.

const squash = (text) => String(text ?? '').replace(/[\s"'“”‘’·ㆍ,.:;()[\]「」『』<>~\-–—*※□○●▶]/g, '');

/** 인용문이 본문에 그대로 있거나, 인용문의 조각 대부분이 본문에 있으면 참. */
export function isQuoted(quote, text) {
  const source = squash(text);
  const target = squash(quote);
  if (!target) return false;
  if (source.includes(target)) return true;
  // 여러 문장을 이어 붙여 인용한 경우: 원래 구분자로 나눈 조각이 대부분 본문에 있어야 한다.
  const pieces = String(quote).split(/[/\n|]|\.\s/).map(squash).filter((piece) => piece.length >= 4);
  if (pieces.length === 0) return false;
  return pieces.filter((piece) => source.includes(piece)).length / pieces.length >= 0.7;
}

/** 금액 근거가 본문에 없으면 금액을 버린다. */
export function verifyExtraction(extracted, text) {
  if (!extracted.maxAmountKrw || isQuoted(extracted.evidence.amount, text)) return extracted;
  return { ...extracted, maxAmountKrw: null, evidence: { ...extracted.evidence, amount: null } };
}
