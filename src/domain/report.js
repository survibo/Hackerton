// 놓친 금액 리포트: 판정 결과를 "놓친 지원금 / 놓친 기회 / 신청 가능 / 확인 필요"로 나누고 금액을 집계한다.
import { judge, VERDICT } from './eligibility.js';
import { SUPPORT_TYPE } from '../extract/schema.js';

const DAY_MS = 24 * 60 * 60 * 1000;
export const WINDOW_DAYS = 30;
export const WINDOW_OPTIONS = [30, 90, 365];

// 돈이 오가는 지원 유형. 이 중 보조금만 "놓친 지원금" 합계에 넣는다.
const CASH_TYPES = [SUPPORT_TYPE.GRANT, SUPPORT_TYPE.INVESTMENT, SUPPORT_TYPE.LOAN, SUPPORT_TYPE.PRIZE];
export const isCashSupport = (notice) => CASH_TYPES.includes(notice.supportType);

const toDay = (isoDate) => Date.parse(`${isoDate}T00:00:00Z`);

export function daysBetween(fromIso, toIso) {
  return Math.round((toDay(toIso) - toDay(fromIso)) / DAY_MS);
}

function totalsOf(items) {
  const withAmount = items.filter((item) => item.notice.maxAmountKrw);
  return {
    count: items.length,
    amountKnownCount: withAmount.length,
    totalMaxAmountKrw: withAmount.reduce((sum, item) => sum + item.notice.maxAmountKrw, 0),
  };
}

/** 건수와 금액을 집계한다. 대표 금액(grant)은 보조금만이고, 투자·융자·상금은 유형별로 따로 낸다. */
function summarize(items) {
  const ofType = (type) => items.filter((item) => item.notice.supportType === type);
  return {
    count: items.length,
    grant: totalsOf(ofType(SUPPORT_TYPE.GRANT)),
    otherCash: [SUPPORT_TYPE.INVESTMENT, SUPPORT_TYPE.LOAN, SUPPORT_TYPE.PRIZE]
      .map((type) => ({ type, ...totalsOf(ofType(type)) }))
      .filter((totals) => totals.count > 0),
    items,
  };
}

// 보조금을 먼저, 그 안에서는 금액이 큰 순서로.
const byGrantThenAmount = (a, b) =>
  (b.notice.supportType === SUPPORT_TYPE.GRANT) - (a.notice.supportType === SUPPORT_TYPE.GRANT)
  || (b.notice.maxAmountKrw ?? 0) - (a.notice.maxAmountKrw ?? 0);
const byDeadlineAsc = (a, b) => a.daysLeft - b.daysLeft;
const byDeadlineDesc = (a, b) => b.daysLeft - a.daysLeft;

/**
 * @param profile 회사 프로필
 * @param notices 정규화된 공고 목록 (applyEnd: 'YYYY-MM-DD')
 * @param asOf 기준일 'YYYY-MM-DD'
 * @param windowDays 며칠 전에 마감된 공고까지 볼지
 */
export function buildReport(profile, notices, asOf, windowDays = WINDOW_DAYS) {
  const missedFunding = []; // 자격 충족 + 마감 + 돈이 오가는 지원
  const missedOther = []; //   자격 충족 + 마감 + 교육·공간·행사 등
  const open = [];
  const needsCheck = [];
  let scanned = 0;

  for (const notice of notices) {
    if (!notice.applyEnd) continue;
    const daysLeft = daysBetween(asOf, notice.applyEnd);
    if (daysLeft < -windowDays) continue; // 기간보다 전에 마감된 공고는 범위 밖
    scanned += 1;

    const judgement = judge(profile, notice.conditions);
    if (judgement.verdict === VERDICT.FAIL) continue;

    const item = { notice, daysLeft, ...judgement };
    if (judgement.verdict === VERDICT.UNKNOWN) needsCheck.push(item);
    else if (daysLeft >= 0) open.push(item);
    else if (isCashSupport(notice)) missedFunding.push(item);
    else missedOther.push(item);
  }

  return {
    asOf,
    windowDays,
    scanned,
    missedFunding: summarize(missedFunding.sort(byGrantThenAmount)),
    missedOther: summarize(missedOther.sort(byDeadlineDesc)),
    open: summarize(open.sort(byDeadlineAsc)),
    needsCheck: summarize(needsCheck.sort(byDeadlineAsc)),
  };
}
