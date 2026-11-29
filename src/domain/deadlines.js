// 마감 캘린더에 올릴 일정: 담아 둔 공고, 지금 신청할 수 있는 공고, 조건 확인이 남은 접수 중 공고.

export const DEADLINE_KIND = Object.freeze({ TRACKED: 'tracked', OPEN: 'open', CHECK: 'check' });

const entryOf = (kind) => ({ notice, daysLeft, status = null }) => ({
  id: notice.id,
  title: notice.title,
  url: notice.url,
  applyEnd: notice.applyEnd,
  daysLeft,
  kind,
  status,
  supportType: notice.supportType ?? null,
  maxAmountKrw: notice.maxAmountKrw ?? null,
});

/**
 * @param report buildReport 결과 (공고 목록이 들어 있는 것)
 * @param tracked trackedItems 결과
 * @returns 마감일 순. 같은 공고는 한 번만, 담은 공고 > 신청 가능 > 확인 필요 순으로 우선한다.
 */
export function deadlineEntries(report, tracked) {
  const stillOpen = (item) => item.daysLeft >= 0;
  const candidates = [
    ...tracked.map(entryOf(DEADLINE_KIND.TRACKED)), // 담은 공고는 마감된 뒤에도 달력에 남긴다
    ...report.open.items.filter(stillOpen).map(entryOf(DEADLINE_KIND.OPEN)),
    ...report.needsCheck.items.filter(stillOpen).map(entryOf(DEADLINE_KIND.CHECK)),
  ];
  const seen = new Set();
  return candidates
    .filter((entry) => !seen.has(entry.id) && seen.add(entry.id))
    .sort((a, b) => a.applyEnd.localeCompare(b.applyEnd));
}
