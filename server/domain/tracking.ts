// 담아 둔 공고: 목록, 마감 일정, 마감 전 재알림 대상 계산. 순수 함수만 둔다.
import { DEADLINE_KIND, TRACK_STATUS } from '../../shared/constants.js';
import type { DeadlineEntry, DeadlineKind, Notice, Profile, Report, TrackStatus, TrackedItem } from '../../shared/types.js';
import { judge } from './eligibility.js';
import { daysBetween, type ResolverFor } from './report.js';

/** 공고 id → 담은 상태와 이미 보낸 재알림 단계(마감 며칠 전) */
export type Tracked = Record<string, { status: TrackStatus; reminded: number[] }>;

// 마감 며칠 전에 다시 알릴지. 큰 값부터 작은 값 순서로 한 번씩만 알린다.
export const REMIND_DAYS_BEFORE = [7, 1];

/** 담아 둔 공고 목록. 접수 중인 것을 마감이 가까운 순으로 먼저, 마감된 것은 최근 순으로 뒤에. */
export function trackedItems(profile: Profile, notices: Notice[], tracked: Tracked, asOf: string, resolverFor: ResolverFor = () => undefined): TrackedItem[] {
  return notices
    .filter((notice) => tracked[notice.id] && notice.applyEnd)
    .map((notice) => ({
      notice,
      daysLeft: daysBetween(asOf, notice.applyEnd!),
      status: tracked[notice.id].status,
      ...judge(profile, notice.conditions, resolverFor(notice.id)),
    }))
    .sort((a, b) => Number(a.daysLeft < 0) - Number(b.daysLeft < 0) || Math.abs(a.daysLeft) - Math.abs(b.daysLeft));
}

/**
 * 지금 재알림을 보내야 하는 공고. 아직 신청하지 않은("관심") 접수 중 공고만 대상이다.
 * stage: 해당하는 가장 가까운 단계 (마감 며칠 전)
 */
export function dueReminders(tracked: Tracked, notices: Notice[], asOf: string): { notice: Notice; daysLeft: number; stage: number }[] {
  const due = [];
  for (const notice of notices) {
    const entry = tracked[notice.id];
    if (entry?.status !== TRACK_STATUS.WATCHING || !notice.applyEnd) continue;
    const daysLeft = daysBetween(asOf, notice.applyEnd);
    if (daysLeft < 0) continue;
    const stage = [...REMIND_DAYS_BEFORE].reverse().find((days) => daysLeft <= days);
    if (stage !== undefined && !entry.reminded.includes(stage)) due.push({ notice, daysLeft, stage });
  }
  return due;
}

/**
 * 마감 일정: 담아 둔 공고, 지금 신청할 수 있는 공고, 조건 확인이 남은 접수 중 공고.
 * 마감일 순. 같은 공고는 한 번만, 담은 공고 > 신청 가능 > 확인 필요 순으로 우선한다.
 */
export function deadlineEntries(report: Report, tracked: TrackedItem[]): DeadlineEntry[] {
  const entryOf = (kind: DeadlineKind) => ({ notice, daysLeft, status = null }: { notice: Notice; daysLeft: number; status?: TrackStatus | null }): DeadlineEntry => ({
    id: notice.id,
    title: notice.title,
    url: notice.url,
    applyEnd: notice.applyEnd!,
    daysLeft,
    kind,
    status,
    supportType: notice.supportType,
    maxAmountKrw: notice.maxAmountKrw,
  });
  const stillOpen = (item: { daysLeft: number }) => item.daysLeft >= 0;
  const candidates = [
    ...tracked.map(entryOf(DEADLINE_KIND.TRACKED)), // 담은 공고는 마감된 뒤에도 일정에 남긴다
    ...report.open.items.filter(stillOpen).map(entryOf(DEADLINE_KIND.OPEN)),
    ...report.needsCheck.items.filter(stillOpen).map(entryOf(DEADLINE_KIND.CHECK)),
  ];
  const seen = new Set<string>();
  return candidates
    .filter((entry) => !seen.has(entry.id) && seen.add(entry.id))
    .sort((a, b) => a.applyEnd.localeCompare(b.applyEnd));
}
