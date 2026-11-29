// 새 공고 → 구독자마다 자격 판정 → 자격이 되는 사람에게만 알림 → 내역 저장.
import { judge, VERDICT } from '../domain/eligibility.js';
import { daysBetween } from '../domain/report.js';
import { formatKrw } from '../domain/money.js';
import { readJson, writeJson } from '../storage/jsonFile.js';

const MAX_LOG = 100;

function describeDeadline(applyEnd, today) {
  if (!applyEnd) return '마감일 확인 필요';
  const daysLeft = daysBetween(today, applyEnd);
  if (daysLeft < 0) return '이미 마감';
  return daysLeft === 0 ? '오늘 마감' : `마감 D-${daysLeft}`;
}

function buildAlert(notice, judgement, today) {
  const amount = notice.maxAmountKrw ? `${notice.supportType ?? ''} 최대 ${formatKrw(notice.maxAmountKrw)}`.trim() : null;
  const headline = judgement ? `자격 ${judgement.verdict}` : '판정 보류';
  const unresolved = judgement?.checks.filter((c) => c.verdict !== VERDICT.PASS).map((c) => `${c.name}: ${c.reason}`) ?? [];

  return {
    title: [headline, describeDeadline(notice.applyEnd, today), amount].filter(Boolean).join(' · '),
    message: [notice.title, `출처: ${notice.sourceName}`, ...unresolved, '※ 참고용입니다. 공고 원문을 확인하세요.'].join('\n'),
    url: notice.url,
  };
}

/**
 * @param {{notifier: object, subscribers: {all: () => object[]}, getToday: () => string, logPath: string,
 *          resolverFor?: (subscriber: object) => (noticeId: string) => Function}} deps
 *   resolverFor: 구독자의 회사 사실과 확인 결과로 추가 조건을 해소한다. 없으면 추가 조건은 모두 확인 필요로 남는다.
 */
export async function createAlertService({ notifier, subscribers, getToday, logPath, resolverFor = () => () => undefined }) {
  const log = await readJson(logPath, []);

  /** 한 구독자에 대한 판정과 발송. 자격이 안 되는 공고는 휴대폰을 울리지 않는다. */
  async function evaluateFor(subscriber, notice, { silent }) {
    const today = getToday();
    const judgement = notice.conditions ? judge(subscriber.profile, notice.conditions, resolverFor(subscriber)(notice.id)) : null;
    const alert = buildAlert(notice, judgement, today);
    const shouldNotify = !silent && judgement?.verdict !== VERDICT.FAIL;
    return {
      alert,
      verdict: judgement?.verdict ?? null,
      checks: judgement?.checks ?? [],
      notified: shouldNotify,
      deliveries: shouldNotify ? await notifier.send(alert, subscriber) : [],
    };
  }

  /**
   * @param notice { title, url, sourceName, conditions|null, applyEnd, supportType, maxAmountKrw }
   *   conditions가 null이면 조건 추출에 실패한 공고다. "새 공고가 떴다"는 사실만 알린다.
   * @param {{silent?: boolean, error?: string}} options silent: 기존 글 미리보기처럼 알림 없이 기록만 남길 때
   */
  async function publish(notice, { silent = false, error = null } = {}) {
    const results = {};
    for (const subscriber of subscribers.all()) {
      if (!subscriber.profile) continue;
      results[subscriber.id] = await evaluateFor(subscriber, notice, { silent });
    }

    log.unshift({
      at: new Date().toISOString(),
      source: notice.sourceName,
      post: { title: notice.title, url: notice.url },
      preview: silent,
      error,
      results,
    });
    log.length = Math.min(log.length, MAX_LOG);
    await writeJson(logPath, log);
  }

  /** 한 구독자가 볼 알림 내역. 다른 구독자의 판정 결과는 내려주지 않는다. */
  const recentFor = (subscriberId, limit = 20) => log
    .filter((entry) => entry.results[subscriberId])
    .slice(0, limit)
    .map(({ results, ...entry }) => ({ ...entry, ...results[subscriberId] }));

  return { publish, recentFor };
}
