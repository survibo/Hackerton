// 놓친 금액 리포트: 판정 결과를 접수 중(신청 가능 / 확인 필요)과 마감(놓친 지원금 / 조건부로 놓침 / 놓친 기회)으로 나누고 금액을 집계한다.
import { EXTRA_CHECK, FREE_DETAIL_COUNT, SUPPORT_TYPE, VERDICT, WINDOW_DAYS } from '../../shared/constants.js';
import type { Gap, Headline, Judgement, Notice, Profile, Report, ReportGroup, ReportGroupKey, ReportItem, SupportType, Totals } from '../../shared/types.js';
import { ageMargin, judge, stageMargin, type RequirementResolver } from './eligibility.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS_PER_YEAR = 365;

/** 공고 id → 그 공고의 추가 조건 해소 함수 */
export type ResolverFor = (noticeId: string) => RequirementResolver | undefined;

// 돈이 오가는 지원 유형. 이 중 보조금만 "놓친 지원금" 합계에 넣는다.
const CASH_TYPES: (SupportType | null)[] = [SUPPORT_TYPE.GRANT, SUPPORT_TYPE.INVESTMENT, SUPPORT_TYPE.LOAN, SUPPORT_TYPE.PRIZE];
export const isCashSupport = (notice: Notice) => CASH_TYPES.includes(notice.supportType);

const toDay = (isoDate: string) => Date.parse(`${isoDate}T00:00:00Z`);

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((toDay(toIso) - toDay(fromIso)) / DAY_MS);
}

/**
 * 같은 사업의 차수·기간연장 공고를 하나로 묶기 위한 키.
 * 예: "특허 바우처 지원사업 (상반기 / 5차)"와 "(하반기 1차)"는 같은 키가 된다.
 */
export function programKey(title: string): string {
  return title
    .split(/[｜|]/)[0]
    .replace(/\([^)]*\)|\[[^\]]*\]|【[^】]*】/g, ' ') // 괄호 안의 차수, 기간, 주관사 표기
    .replace(/제?\s*\d+\s*(차|회|기|분기)/g, ' ')
    .replace(/(상반기|하반기|기간\s*연장|추가|재공고|수정|변경)/g, ' ')
    .replace(/(모집\s*공고|모집|공고|안내|참여\s*기업|참가\s*기업|참여자)/g, ' ')
    .replace(/20\d{2}\s*년?도?/g, ' ')
    .replace(/[^0-9a-zA-Z가-힣]/g, '')
    .toLowerCase();
}

const amountOf = (item: ReportItem) => item.notice.maxAmountKrw ?? 0;

/** 같은 사업의 공고가 여러 건이면 하나만 남긴다. 금액이 큰 것, 그다음 마감이 늦은 것을 대표로 삼는다. */
function collapseRounds(items: ReportItem[]): ReportItem[] {
  const byProgram = new Map<string, ReportItem[]>();
  for (const item of items) {
    const key = programKey(item.notice.title) || item.notice.id;
    byProgram.set(key, [...(byProgram.get(key) ?? []), item]);
  }
  return [...byProgram.values()].map((group) => {
    const [representative] = group.sort((a, b) => amountOf(b) - amountOf(a) || b.daysLeft - a.daysLeft);
    return { ...representative, rounds: group.length };
  });
}

/** 마감된 공고는 마감 당시의 업력으로 판정한다. 지금 3년 차라도 10개월 전에는 2년 차였다. */
function profileAtDeadline(profile: Profile, daysLeft: number): Profile {
  if (daysLeft >= 0) return profile;
  return { ...profile, yearsInBusiness: profile.yearsInBusiness + daysLeft / DAYS_PER_YEAR };
}

function totalsOf(items: ReportItem[]): Totals {
  const withAmount = items.filter((item) => item.notice.maxAmountKrw);
  return {
    count: items.length,
    amountKnownCount: withAmount.length,
    totalMaxAmountKrw: withAmount.reduce((sum, item) => sum + amountOf(item), 0),
  };
}

/** 건수와 금액을 집계한다. 대표 금액(grant)은 보조금만이고, 투자·융자·상금은 유형별로 따로 낸다. */
function summarize(items: ReportItem[]): ReportGroup {
  const ofType = (type: SupportType) => items.filter((item) => item.notice.supportType === type);
  return {
    count: items.length,
    grant: totalsOf(ofType(SUPPORT_TYPE.GRANT)),
    otherCash: [SUPPORT_TYPE.INVESTMENT, SUPPORT_TYPE.LOAN, SUPPORT_TYPE.PRIZE]
      .map((type) => ({ type, ...totalsOf(ofType(type)) }))
      .filter((totals) => totals.count > 0),
    items,
  };
}

type Order = (a: ReportItem, b: ReportItem) => number;
const isGrant = (item: ReportItem) => item.notice.supportType === SUPPORT_TYPE.GRANT;
// 보조금을 먼저, 그 안에서는 금액이 큰 순서로.
const byGrantThenAmount: Order = (a, b) => Number(isGrant(b)) - Number(isGrant(a)) || amountOf(b) - amountOf(a);
// 조건 하나 차이: 근소한 차이를 먼저 보여준다.
const byCloseGap: Order = (a, b) => Number(b.gap?.close ?? false) - Number(a.gap?.close ?? false);
// 접수 중인 공고: 돈이 오가는 지원을 먼저, 그 안에서는 마감이 가까운 순서로.
const byCashThenDeadline: Order = (a, b) => Number(isCashSupport(b.notice)) - Number(isCashSupport(a.notice)) || a.daysLeft - b.daysLeft;
const byDeadlineDesc: Order = (a, b) => b.daysLeft - a.daysLeft;

/** 지역·업력·연령·업종은 모두 충족했고, 서류로 확인해야 하는 추가 조건만 남은 경우. */
const onlyExtraConditionOpen = (judgement: Judgement) =>
  judgement.checks.every((check) => check.verdict === VERDICT.PASS || check.name === EXTRA_CHECK);

// 조건 차이로 보지 않는 미충족: 창업기업 대상이 아닌 공고(주관기관 모집 등), 사용자가 해당 없음으로 확인한 추가 조건.
const NOT_ADJUSTABLE = ['신청 대상', EXTRA_CHECK];
/**
 * 조건 하나 차이: 미충족이 정확히 하나이고 나머지 기본 조건은 모두 충족한 경우, 그 미충족 항목을 돌려준다.
 * 폭넓게 찾아보려는 사용자에게 "무엇이 달라서 안 됐는지"를 보여주기 위한 것이다.
 */
function singleGapOf(judgement: Judgement, profile: Profile, notice: Notice): Gap | null {
  const failed = judgement.checks.filter((check) => check.verdict === VERDICT.FAIL);
  if (failed.length !== 1 || NOT_ADJUSTABLE.includes(failed[0].name)) return null;
  const othersClear = judgement.checks.every((check) =>
    check === failed[0] || check.verdict === VERDICT.PASS || check.name === EXTRA_CHECK);
  if (!othersClear) return null;
  const { name, reason } = failed[0];
  // 정도를 잴 수 있는 것은 업력과 나이뿐이다. 지역과 업종은 같거나 다르거나 둘 중 하나다.
  const measured = name === '업력' ? stageMargin(profile.yearsInBusiness, notice.conditions.stages ?? [])
    : name === '대표 나이' ? ageMargin(profile.ceoAge, notice.conditions.ageBands ?? [])
    : null;
  return { name, reason, margin: measured?.margin ?? null, close: measured?.close ?? false };
}

const grantAmount = (item: ReportItem) => (isGrant(item) ? amountOf(item) : 0);
const sumGrants = (items: ReportItem[]) => items.reduce((sum, item) => sum + grantAmount(item), 0);

/**
 * 화면 맨 위에 쓰는 금액 범위.
 * confirmed: 모든 조건이 확인된 마감 보조금.  max: 거기에 "추가 조건만 맞았다면" 받을 수 있었던 보조금을 더한 값.
 */
function headlineOf(confirmed: ReportItem[], conditional: ReportItem[]): Headline {
  const withGrant = (items: ReportItem[]) => items.filter((item) => grantAmount(item) > 0);
  const all = [...withGrant(confirmed), ...withGrant(conditional)];
  const latest = [...all].sort(byDeadlineDesc)[0];
  const biggest = [...all].sort((a, b) => grantAmount(b) - grantAmount(a))[0];
  const brief = (item?: ReportItem) => item && { title: item.notice.title, url: item.notice.url, amountKrw: grantAmount(item), daysAgo: -item.daysLeft };
  return {
    confirmedKrw: sumGrants(confirmed),
    confirmedCount: withGrant(confirmed).length,
    maxKrw: sumGrants(confirmed) + sumGrants(conditional),
    maxCount: all.length,
    latest: brief(latest),
    biggest: brief(biggest),
  };
}

/** 마감 월별로 놓친 보조금을 모은다 (최근 12개월, 오래된 달부터). */
function monthlyOf(confirmed: ReportItem[], conditional: ReportItem[], asOf: string): Report['monthly'] {
  const months = Array.from({ length: 12 }, (_, back) => {
    const date = new Date(`${asOf.slice(0, 7)}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - (11 - back));
    return { month: date.toISOString().slice(0, 7), confirmedKrw: 0, conditionalKrw: 0 };
  });
  const add = (items: ReportItem[], field: 'confirmedKrw' | 'conditionalKrw') => {
    for (const item of items) {
      const bucket = months.find((entry) => entry.month === item.notice.applyEnd!.slice(0, 7));
      if (bucket) bucket[field] += grantAmount(item);
    }
  };
  add(confirmed, 'confirmedKrw');
  add(conditional, 'conditionalKrw');
  return months;
}

/**
 * @param profile 회사 프로필 (업력은 기준일 현재)
 * @param asOf 기준일 'YYYY-MM-DD'
 * @param windowDays 며칠 전에 마감된 공고까지 볼지
 * @param resolverFor 로그인한 계정의 확인 결과와 회사 사실을 반영한다
 */
export function buildReport(profile: Profile, notices: Notice[], asOf: string, windowDays: number = WINDOW_DAYS, resolverFor: ResolverFor = () => undefined): Report {
  const open: ReportItem[] = []; //              접수 중 + 자격 충족
  const needsCheck: ReportItem[] = []; //        접수 중 + 확인하지 못한 조건이 있음
  const missedFunding: ReportItem[] = []; //     마감 + 자격 충족 + 돈이 오가는 지원
  const missedConditional: ReportItem[] = []; // 마감 + 확인하지 못한 조건이 있음 + 돈이 오가는 지원
  const missedOther: ReportItem[] = []; //       마감 + 미충족이 아님 + 교육·공간·행사 등
  const nearOpen: ReportItem[] = []; //          접수 중 + 조건 하나만 달라서 미충족인, 돈이 오가는 지원
  const nearMiss: ReportItem[] = []; //          마감 + 조건 하나만 달라서 미충족인, 돈이 오가는 지원
  let scanned = 0;

  for (const notice of notices) {
    if (!notice.applyEnd) continue;
    const daysLeft = daysBetween(asOf, notice.applyEnd);
    if (daysLeft < -windowDays) continue; // 기간보다 전에 마감된 공고는 범위 밖
    scanned += 1;

    const profileThen = profileAtDeadline(profile, daysLeft);
    const judgement = judge(profileThen, notice.conditions, resolverFor(notice.id));
    const item: ReportItem = { notice, daysLeft, ...judgement };
    if (judgement.verdict === VERDICT.FAIL) {
      const gap = isCashSupport(notice) && singleGapOf(judgement, profileThen, notice);
      if (gap) (daysLeft >= 0 ? nearOpen : nearMiss).push({ ...item, gap });
    } else if (daysLeft >= 0) (judgement.verdict === VERDICT.PASS ? open : needsCheck).push(item);
    else if (!isCashSupport(notice)) missedOther.push(item);
    else (judgement.verdict === VERDICT.PASS ? missedFunding : missedConditional).push(item);
  }

  const confirmed = collapseRounds(missedFunding).sort(byGrantThenAmount);
  // 조건부로 놓친 공고: 추가 조건만 남은 것(자격이 됐을 가능성이 높은 쪽)을 먼저 보여준다.
  const conditional = collapseRounds(missedConditional)
    .sort((a, b) => Number(onlyExtraConditionOpen(b)) - Number(onlyExtraConditionOpen(a)) || byGrantThenAmount(a, b));
  // 큰 숫자에는 기본 조건을 모두 충족하고 확인할 추가 요건이 하나뿐인 공고만 더한다. 그보다 불확실한 것까지 넣으면 과장이 된다.
  const openRequirements = (item: ReportItem) =>
    item.checks.find((check) => check.name === EXTRA_CHECK)?.requirements?.filter((requirement) => requirement.met === null).length ?? 0;
  const plausible = conditional.filter((item) => onlyExtraConditionOpen(item) && openRequirements(item) <= 1);

  return {
    asOf,
    windowDays,
    scanned,
    headline: headlineOf(confirmed, plausible),
    monthly: monthlyOf(confirmed, plausible, asOf),
    missedFunding: summarize(confirmed),
    missedConditional: summarize(conditional),
    missedOther: summarize(collapseRounds(missedOther).sort((a, b) => Number(b.verdict === VERDICT.PASS) - Number(a.verdict === VERDICT.PASS) || byDeadlineDesc(a, b))),
    open: summarize(collapseRounds(open).sort(byCashThenDeadline)), // 출처가 달라도 같은 사업이면 한 건
    needsCheck: summarize(collapseRounds(needsCheck).sort(byCashThenDeadline)),
    nearOpen: summarize(collapseRounds(nearOpen).sort((a, b) => byCloseGap(a, b) || a.daysLeft - b.daysLeft)),
    nearMiss: summarize(collapseRounds(nearMiss).sort((a, b) => byCloseGap(a, b) || amountOf(b) - amountOf(a))),
  };
}

const GROUPS: ReportGroupKey[] = ['missedFunding', 'missedConditional', 'missedOther', 'open', 'needsCheck', 'nearOpen', 'nearMiss'];

function mapItems<T extends Report>(report: T, change: (items: ReportItem[], key: ReportGroupKey) => ReportItem[]): T {
  const changed = { ...report };
  for (const key of GROUPS) changed[key] = { ...report[key], items: change(report[key].items, key) };
  return changed;
}

/** 첫 화면용: 공고 목록을 빼고 숫자만 남긴다 (응답 크기를 줄인다). 신청 가능 공고만 앞의 몇 건을 남긴다. */
const OPEN_PREVIEW_COUNT = 3;
export function withoutItems<T extends Report>(report: T): T {
  return mapItems(report, (items, key) => (key === 'open' ? items.slice(0, OPEN_PREVIEW_COUNT) : []));
}

/**
 * 무료 플랜용: 목록마다 앞의 몇 건만 판정 근거를 남기고, 나머지는 서버에서 지운다.
 * 추가 조건 문장은 남긴다. 사용자가 직접 확인해 계정에 쌓아야 하는 정보라서 플랜과 무관하게 보여준다.
 */
export function redactForFreePlan<T extends Report>(report: T, freeCount: number = FREE_DETAIL_COUNT): T {
  return mapItems(report, (items) => items.map((item, index) => (index < freeCount ? item : {
    ...item,
    locked: true,
    checks: item.checks.map(({ name, verdict, requirements }) => ({ name, verdict, reason: null, ...(requirements ? { requirements } : {}) })),
    ...(item.gap ? { gap: { name: item.gap.name, reason: null, margin: null, close: null } } : {}),
    notice: { ...item.notice, evidence: {} },
  })));
}
