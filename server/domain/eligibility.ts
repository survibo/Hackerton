// 자격 판정: 회사 프로필 + 공고 조건 → 충족 / 미충족 / 확인 필요.
// 순수 함수만 둔다. 조건이 null이면 "공고에서 확인하지 못함"을 뜻한다.
import { EXTRA_CHECK, NATIONWIDE, OTHER_INDUSTRY, VERDICT } from '../../shared/constants.js';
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

/** 미충족인 조건이 기준에서 얼마나 벗어났는지 */
export interface Margin { margin: string; close: boolean }

const CLOSE_YEARS = 1;
const CLOSE_AGE = 2;

/**
 * 업력이 대상 구간에서 얼마나 벗어났는지. 공고의 구간이 연 단위라서 "몇 년 이내"까지만 말한다.
 * 예비창업자인데 창업기업만 대상이면 창업하면 풀리는 차이로 본다.
 */
export function stageMargin(yearsInBusiness: number, allowed: string[]): Margin | null {
  const list = allowed.map(normalize);
  const tiers = STAGE_TIERS.map((tier, index) => ({ ...tier, from: STAGE_TIERS[index - 1]?.under ?? 0 })).filter((tier) => list.includes(tier.label));
  if (tiers.length === 0) return null; // 예비창업자만 대상이거나 알 수 없는 표기
  if (yearsInBusiness < 0) return { margin: '사업자 등록을 하면 대상 업력이 됨', close: true };

  const limit = Math.max(...tiers.map((tier) => tier.under));
  if (yearsInBusiness >= limit) {
    const within = Math.floor(yearsInBusiness - limit) + 1;
    return { margin: `기준(${limit}년 미만)을 ${within}년 이내로 넘음`, close: within <= CLOSE_YEARS };
  }
  const starts = tiers.map((tier) => tier.from).filter((from) => from > yearsInBusiness);
  if (starts.length === 0) return null;
  const from = Math.min(...starts);
  const within = Math.ceil(from - yearsInBusiness);
  return { margin: `기준(${from}년 이상)까지 ${within}년 이내 남음`, close: within <= CLOSE_YEARS };
}

const AGE_RANGES = [
  { label: '만 20세 미만', min: -Infinity, max: 19 },
  { label: '만 20세 이상 ~ 만 39세 이하', min: 20, max: 39 },
  { label: '만 40세 이상', min: 40, max: Infinity },
].map((range) => ({ ...range, label: normalize(range.label) }));

/** 대표 나이가 대상 연령대에서 몇 살 벗어났는지 (가장 가까운 연령대 기준) */
export function ageMargin(age: number, allowed: string[]): Margin | null {
  const list = allowed.map(normalize);
  const nearest = AGE_RANGES.filter((range) => list.includes(range.label))
    .map((range) => (age > range.max ? { years: age - range.max, text: `상한(만 ${range.max}세)보다 ${age - range.max}세 많음` }
      : { years: range.min - age, text: `하한(만 ${range.min}세)보다 ${range.min - age}세 적음` }))
    .filter((gap) => gap.years > 0)
    .sort((a, b) => a.years - b.years)[0];
  return nearest ? { margin: nearest.text, close: nearest.years <= CLOSE_AGE } : null;
}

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

/**
 * 업종: 회사의 업종 중 하나라도 대상이면 충족.
 * 공고에 "기타"(우리 목록으로 분류하지 못한 분야)가 있으면 겹치는 업종이 없어도 미충족으로 단정하지 않는다.
 */
function checkIndustry({ industries: allowed }: Conditions, mine: string[]): Check {
  const name = '업종';
  if (!allowed || allowed.length === 0) return { name, verdict: VERDICT.UNKNOWN, reason: '공고에서 조건을 확인하지 못함' };
  const list = allowed.map(normalize);
  const described = `대상 업종: ${allowed.join(', ')} / 우리 회사: ${mine.join(', ')}`;
  const matched = list.includes(ALL) || mine.some((industry) => industry !== OTHER_INDUSTRY && list.includes(normalize(industry)));
  if (matched) return { name, verdict: VERDICT.PASS, reason: described };
  if (list.includes(OTHER_INDUSTRY)) return { name, verdict: VERDICT.UNKNOWN, reason: `${described} — 분류하기 어려운 분야가 포함돼 있어 원문의 모집 분야를 확인해 주세요` };
  return { name, verdict: VERDICT.FAIL, reason: `${described} (대상 아님)` };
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
    checkIndustry(conditions, profile.industries),
    checkExtraRequirements(conditions, resolveRequirement),
  ].filter((check): check is Check => check !== null);

  return { verdict: overallVerdict(checks), checks };
}
