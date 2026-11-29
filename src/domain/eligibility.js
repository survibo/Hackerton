// 자격 판정: 회사 프로필 + 공고 조건 → 충족 / 미충족 / 확인 필요.
// 순수 함수만 둔다. 조건이 null이면 "공고에서 확인하지 못함"을 뜻한다.

export const VERDICT = Object.freeze({
  PASS: '충족',
  FAIL: '미충족',
  UNKNOWN: '확인 필요',
});

export const ALL = '전체';

// K-Startup 공고가 쓰는 업력 구간. 회사는 자기 업력보다 큰 가장 작은 구간에 속한다.
const STAGE_TIERS = [
  { label: '1년미만', under: 1 },
  { label: '2년미만', under: 2 },
  { label: '3년미만', under: 3 },
  { label: '5년미만', under: 5 },
  { label: '7년미만', under: 7 },
  { label: '10년미만', under: 10 },
];
export const PRE_FOUNDER = '예비창업자';

export function stageOf(yearsInBusiness) {
  if (yearsInBusiness === null || yearsInBusiness === undefined) return null;
  if (yearsInBusiness < 0) return PRE_FOUNDER;
  const tier = STAGE_TIERS.find((t) => yearsInBusiness < t.under);
  return tier ? tier.label : '10년이상';
}

const AGE_BANDS = [
  { label: '만 20세 미만', test: (age) => age < 20 },
  { label: '만 20세 이상 ~ 만 39세 이하', test: (age) => age >= 20 && age <= 39 },
  { label: '만 40세 이상', test: (age) => age >= 40 },
];

export function ageBandOf(age) {
  return AGE_BANDS.find((band) => band.test(age))?.label ?? null;
}

const normalize = (text) => String(text).replace(/\s+/g, '');

function checkMembership(name, allowed, value, describe) {
  if (!allowed || allowed.length === 0) {
    return { name, verdict: VERDICT.UNKNOWN, reason: '공고에서 조건을 확인하지 못함' };
  }
  const list = allowed.map(normalize);
  const pass = list.includes(normalize(ALL)) || list.includes(normalize(value));
  return {
    name,
    verdict: pass ? VERDICT.PASS : VERDICT.FAIL,
    reason: describe(pass),
  };
}

function checkTarget(conditions) {
  if (conditions.forStartups === null || conditions.forStartups === undefined) {
    return { name: '신청 대상', verdict: VERDICT.UNKNOWN, reason: '창업기업 대상 공고인지 확인하지 못함' };
  }
  return conditions.forStartups
    ? { name: '신청 대상', verdict: VERDICT.PASS, reason: '창업기업·창업자 대상 공고' }
    : { name: '신청 대상', verdict: VERDICT.FAIL, reason: '창업기업 대상이 아님 (주관기관·전문가 모집 등)' };
}

/**
 * @param {{region: string, yearsInBusiness: number, industry: string, ceoAge: number}} profile
 * @param {{regions?: string[]|null, stages?: string[]|null, ageBands?: string[]|null,
 *          industries?: string[]|null, forStartups?: boolean|null}} conditions
 */
export function judge(profile, conditions) {
  const stage = stageOf(profile.yearsInBusiness);
  const ageBand = ageBandOf(profile.ceoAge);

  const checks = [
    checkTarget(conditions),
    checkMembership('지역', conditions.regions?.map((r) => (r === '전국' ? ALL : r)), profile.region,
      (pass) => `대상 지역: ${conditions.regions.join(', ')} / 우리 회사: ${profile.region}${pass ? '' : ' (대상 아님)'}`),
    checkMembership('업력', conditions.stages, stage,
      (pass) => `대상 업력: ${conditions.stages.join(', ')} / 우리 회사: ${stage}${pass ? '' : ' (대상 아님)'}`),
    checkMembership('대표 나이', conditions.ageBands, ageBand,
      (pass) => `대상 연령: ${conditions.ageBands.join(', ')} / 대표: 만 ${profile.ceoAge}세${pass ? '' : ' (대상 아님)'}`),
    checkMembership('업종', conditions.industries, profile.industry,
      (pass) => `대상 업종: ${conditions.industries.join(', ')} / 우리 회사: ${profile.industry}${pass ? '' : ' (대상 아님)'}`),
    checkExtraRequirements(conditions),
  ].filter(Boolean);

  return { verdict: overallVerdict(checks), checks };
}

// 네 가지 항목으로 판정할 수 없는 조건(투자 유치 실적, 특정 대상 등)이 있으면 충족으로 세지 않는다.
function checkExtraRequirements(conditions) {
  const extras = conditions.extraRequirements;
  if (extras === undefined) return null; // 추가 조건을 추출하지 않은 출처
  if (extras === null) return { name: '추가 조건', verdict: VERDICT.UNKNOWN, reason: '추가 자격 조건이 있는지 확인하지 못함' };
  return extras.length === 0
    ? { name: '추가 조건', verdict: VERDICT.PASS, reason: '그 밖의 자격 조건 없음' }
    : { name: '추가 조건', verdict: VERDICT.UNKNOWN, reason: `직접 확인 필요: ${extras.join(', ')}` };
}

function overallVerdict(checks) {
  if (checks.some((c) => c.verdict === VERDICT.FAIL)) return VERDICT.FAIL;
  if (checks.some((c) => c.verdict === VERDICT.UNKNOWN)) return VERDICT.UNKNOWN;
  return VERDICT.PASS;
}
