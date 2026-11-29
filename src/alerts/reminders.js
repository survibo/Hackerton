// 담아 둔 공고의 마감 전 재알림. 구독자마다 보낼 것을 찾아 발송하고, 같은 단계를 두 번 알리지 않도록 기록한다.
import { dueReminders } from '../domain/tracking.js';
import { formatKrw } from '../domain/money.js';

function buildReminder({ notice, daysLeft }) {
  const amount = notice.maxAmountKrw ? `${notice.supportType ?? ''} 최대 ${formatKrw(notice.maxAmountKrw)}`.trim() : null;
  return {
    title: ['담아 둔 공고', daysLeft === 0 ? '오늘 마감' : `마감 D-${daysLeft}`, amount].filter(Boolean).join(' · '),
    message: `${notice.title}\n아직 신청 완료로 표시하지 않았습니다.`,
    url: notice.url,
  };
}

/**
 * @param {{subscribers: object, notifier: {send: Function}, getNotices: () => Promise<object[]>, getToday: () => string}} deps
 */
export function createReminders({ subscribers, notifier, getNotices, getToday }) {
  /** @returns {Promise<number>} 보낸 알림 수 */
  async function run() {
    const notices = await getNotices();
    let sent = 0;
    for (const subscriber of subscribers.all()) {
      const due = dueReminders(subscriber.tracked ?? {}, subscriber.reminded ?? {}, notices, getToday());
      for (const reminder of due) {
        await notifier.send(buildReminder(reminder), subscriber);
        await subscribers.update(subscriber.id, (current) => ({
          reminded: { ...current.reminded, [reminder.notice.id]: [...(current.reminded?.[reminder.notice.id] ?? []), reminder.stage] },
        }));
        sent += 1;
      }
    }
    return sent;
  }
  return { run };
}
