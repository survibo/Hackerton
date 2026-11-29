// 추가 조건 해소: 공고마다 다른 "추가 조건" 문장을, 계정에 쌓인 정보로 충족/미충족으로 바꾼다.
// 근거는 두 가지다. ① 사용자가 그 공고에서 직접 누른 확인 결과  ② 회사 사실(예/아니오) + 문장을 사실에 연결한 규칙.

/** 회사 사실: 예/아니오로 답할 수 있고, 한 번 답하면 여러 공고에 쓰이는 것만 둔다. */
export const COMPANY_FACTS = [
  { key: 'sme', label: '중소기업' },
  { key: 'corporation', label: '법인사업자' },
  { key: 'smallBusiness', label: '소상공인' },
  { key: 'womanCeo', label: '여성 대표' },
  { key: 'student', label: '대표가 대학(원)생' },
  { key: 'manufacturer', label: '제조업' },
  { key: 'exporter', label: '수출 실적 있음' },
  { key: 'invested', label: '투자 유치 이력 있음' },
  { key: 'ventureCertified', label: '벤처·이노비즈 인증' },
  { key: 'patentHolder', label: '특허 보유' },
  { key: 'socialEnterprise', label: '사회적기업·소셜벤처' },
  { key: 'restart', label: '재창업' },
  { key: 'soleCreative', label: '1인 창조기업' },
];
const FACT_KEYS = new Set(COMPANY_FACTS.map((fact) => fact.key));
export const isFactKey = (key) => FACT_KEYS.has(key);

export const MET_BY = Object.freeze({ ANSWER: '내 확인', FACT: '회사 정보' });

/** 문장 비교용 키. 띄어쓰기만 다른 문장은 같은 조건으로 본다. */
export const requirementKey = (text) => String(text).replace(/\s+/g, '');

/** 요청으로 받은 회사 사실에서 아는 항목의 예/아니오만 남긴다. */
export function sanitizeFacts(input) {
  return Object.fromEntries(Object.entries(input ?? {}).filter(([key, value]) => isFactKey(key) && typeof value === 'boolean'));
}

const UNRESOLVED = Object.freeze({ met: null, by: null });

/**
 * @param {{rules?: Record<string, {fact: string, expect: boolean}>, facts?: Record<string, boolean>, answers?: Record<string, boolean>}} known
 *   rules: 문장 키 → 연결된 회사 사실.  answers: 이 공고에서 사용자가 직접 확인한 결과 (문장 키 → 해당 여부)
 * @returns {(text: string) => {met: boolean|null, by: string|null}} 직접 확인한 결과가 회사 사실보다 우선한다
 */
export function createRequirementResolver({ rules = {}, facts = {}, answers = {} }) {
  return (text) => {
    const key = requirementKey(text);
    if (typeof answers[key] === 'boolean') return { met: answers[key], by: MET_BY.ANSWER };
    const rule = rules[key];
    if (rule && typeof facts[rule.fact] === 'boolean') return { met: facts[rule.fact] === rule.expect, by: MET_BY.FACT };
    return UNRESOLVED;
  };
}
