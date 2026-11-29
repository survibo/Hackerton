// 담아 둔 공고: 상태 관리와 마감 전 재알림 대상 계산. 순수 함수만 둔다.
import { judge } from './eligibility.js';
import { daysBetween } from './report.js';

export const TRACK_STATUS = Object.freeze({ WATCHING: '관심', APPLIED: '신청 완료', WON: '선정', LOST: '탈락' });
export const TRACK_STATUSES = Object.values(TRACK_STATUS);

// 마감 며칠 전에 다시 알릴지. 큰 값부터 작은 값 순서로 한 번씩만 알린다.
export const REMIND_DAYS_BEFORE = [7, 1];

/**
 * 담아 둔 공고 목록. 접수 중인 것을 마감이 가까운 순으로 먼저, 마감된 것은 최근 순으로 뒤에.
 * @param tracked { [noticeId]: { status, savedAt } }
 */
export function trackedItems(profile, notices, tracked, asOf, resolverFor = () => undefined) {
  return notices
    .filter((notice) => tracked[notice.id] && notice.applyEnd)
    .map((notice) => ({
      notice,
      daysLeft: daysBetween(asOf, notice.applyEnd),
      status: tracked[notice.id].status,
      ...judge(profile, notice.conditions, resolverFor(notice.id)),
    }))
    .sort((a, b) => (a.daysLeft < 0) - (b.daysLeft < 0) || Math.abs(a.daysLeft) - Math.abs(b.daysLeft));
}

/**
 * 지금 재알림을 보내야 하는 공고. 아직 신청하지 않은("관심") 접수 중 공고만 대상이다.
 * @param reminded { [noticeId]: number[] } 이미 알린 단계(마감 며칠 전)
 * @returns {{notice: object, daysLeft: number, stage: number}[]}
 */
export function dueReminders(tracked, reminded, notices, asOf) {
  const due = [];
  for (const notice of notices) {
    if (tracked[notice.id]?.status !== TRACK_STATUS.WATCHING || !notice.applyEnd) continue;
    const daysLeft = daysBetween(asOf, notice.applyEnd);
    if (daysLeft < 0) continue;
    const stage = [...REMIND_DAYS_BEFORE].reverse().find((days) => daysLeft <= days); // 해당하는 가장 가까운 단계
    if (stage !== undefined && !reminded[notice.id]?.includes(stage)) due.push({ notice, daysLeft, stage });
  }
  return due;
}
