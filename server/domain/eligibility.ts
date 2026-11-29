// 자격 판정: 회사 프로필 + 공고 조건 → 충족 / 미충족 / 확인 필요.
// 순수 함수만 둔다. 조건이 null이면 "공고에서 확인하지 못함"을 뜻한다.
import { EXTRA_CHECK, NATIONWIDE, VERDICT } from '../../shared/constants.js';
import type { Check, Conditions, Judgement, Profile, RequirementState } from '../../shared/types.js';

export const ALL = '전체';
export const PRE_FOUNDER = '예비창업자';

/** 추가 조건 문장 하나를 계정에 쌓인 정보로 해소한 결과 */
export type Resolution = Pick<RequirementState, 'met' | 'by'>;
export type RequirementResolver = (text: string) => Resolution;

const UNRESOLVED: Resolution = Object.freeze({ met: null, by: null });

// K-Startup 공고가 쓰는 업력 구간. 회사는 자기 업력보다 큰 가장 작은 구간에 속한다.
const STAGE_TIERS = [
  { label: '1년미만', under: 1 },
  { label: '2년미만', under: 2 },
  { label: '3년미만', under: 3 },
  { label: '5년미만', under: 5 },
  { label: '7년미만', under: 7 },
  { label: '10년미만', under: 10 },
];

export function stageOf(yearsInBusiness: number): string {
  if (yearsInBusiness < 0) return PRE_FOUNDER;
  return STAGE_TIERS.find((tier) => yearsInBusiness < tier.under)?.label ?? '10년이상';
}

export function ageBandOf(age: number): string {
  if (age < 20) return '만 20세 미만';
  return age <= 39 ? '만 20세 이상 ~ 만 39세 이하' : '만 40세 이상';
}

const normalize = (text: string) => text.replace(/\s+/g, '');

function checkMembership(
  name: string,
  allowed: string[] | null | undefined,
  value: string,
  describe: (allowed: string[], pass: boolean) => string,
): Check {
  if (!allowed || allowed.length === 0) {
    return { name, verdict: VERDICT.UNKNOWN, reason: '공고에서 조건을 확인하지 못함' };
  }
  const list = allowed.map(normalize);
  const pass = list.includes(ALL) || list.includes(normalize(value));
  return { name, verdict: pass ? VERDICT.PASS : VERDICT.FAIL, reason: describe(allowed, pass) };
}

function checkTarget({ forStartups }: Conditions): Check {
  const name = '신청 대상';
  if (forStartups === null || forStartups === undefined) {
    return { name, verdict: VERDICT.UNKNOWN, reason: '창업기업 대상 공고인지 확인하지 못함' };
  }
  return forStartups
    ? { name, verdict: VERDICT.PASS, reason: '창업기업·창업자 대상 공고' }
    : { name, verdict: VERDICT.FAIL, reason: '창업기업 대상이 아님 (주관기관·전문가 모집 등)' };
}

// 네 가지 항목으로 판정할 수 없는 조건(투자 유치 실적, 특정 대상 등)은 해소된 것만 센다.
// 하나라도 해당 없음이면 미충족, 전부 해당이면 충족, 남은 것이 있으면 확인 필요.
function checkExtraRequirements({ extraRequirements: extras }: Conditions, resolve: RequirementResolver): Check | null {
  const name = EXTRA_CHECK;
  if (extras === undefined) return null; // 추가 조건을 추출하지 않은 출처
  if (extras === null) return { name, verdict: VERDICT.UNKNOWN, reason: '추가 자격 조건이 있는지 확인하지 못함' };
  if (extras.length === 0) return { name, verdict: VERDICT.PASS, reason: '그 밖의 자격 조건 없음' };

  const requirements = extras.map((text) => ({ text, ...resolve(text) }));
  const listed = (met: boolean | null) => requirements.filter((r) => r.met === met).map((r) => r.text).join(', ');
  if (requirements.some((r) => r.met === false)) {
    return { name, verdict: VERDICT.FAIL, reason: `해당 없음: ${listed(false)}`, requirements };
  }
  if (requirements.every((r) => r.met === true)) {
    return { name, verdict: VERDICT.PASS, reason: `확인 완료: ${listed(true)}`, requirements };
  }
  return { name, verdict: VERDICT.UNKNOWN, reason: `직접 확인 필요: ${listed(null)}`, requirements };
}

function overallVerdict(checks: Check[]) {
  if (checks.some((check) => check.verdict === VERDICT.FAIL)) return VERDICT.FAIL;
  if (checks.some((check) => check.verdict === VERDICT.UNKNOWN)) return VERDICT.UNKNOWN;
  return VERDICT.PASS;
}

const notTarget = (pass: boolean) => (pass ? '' : ' (대상 아님)');

/**
 * @param resolveRequirement 추가 조건 문장을 계정에 쌓인 정보로 해소한다 (requirements.ts). 없으면 모두 "직접 확인"으로 남는다.
 */
export function judge(profile: Profile, conditions: Conditions, resolveRequirement: RequirementResolver = () => UNRESOLVED): Judgement {
  const stage = stageOf(profile.yearsInBusiness);
  const ageBand = ageBandOf(profile.ceoAge);

  const checks = [
    checkTarget(conditions),
    checkMembership('지역', conditions.regions?.map((region) => (region === NATIONWIDE ? ALL : region)), profile.region,
      (_, pass) => `대상 지역: ${conditions.regions!.join(', ')} / 우리 회사: ${profile.region}${notTarget(pass)}`),
    checkMembership('업력', conditions.stages, stage,
      (allowed, pass) => `대상 업력: ${allowed.join(', ')} / 우리 회사: ${stage}${notTarget(pass)}`),
    checkMembership('대표 나이', conditions.ageBands, ageBand,
      (allowed, pass) => `대상 연령: ${allowed.join(', ')} / 대표: 만 ${profile.ceoAge}세${notTarget(pass)}`),
    checkMembership('업종', conditions.industries, profile.industry,
      (allowed, pass) => `대상 업종: ${allowed.join(', ')} / 우리 회사: ${profile.industry}${notTarget(pass)}`),
    checkExtraRequirements(conditions, resolveRequirement),
  ].filter((check): check is Check => check !== null);

  return { verdict: overallVerdict(checks), checks };
}
