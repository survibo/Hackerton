// 새 글 → 조건 추출 → 자격 판정 → 알림 발송 → 로그 기록.
import { extractConditions } from '../extract/extractor.js';
import { judge, VERDICT } from '../domain/eligibility.js';
import { daysBetween } from '../domain/report.js';
import { formatKrw } from '../domain/money.js';

const MAX_LOG = 50;

function describeDeadline(applyEnd, today) {
  if (!applyEnd) return '마감일 확인 필요';
  const daysLeft = daysBetween(today, applyEnd);
  if (daysLeft < 0) return '이미 마감';
  return daysLeft === 0 ? '오늘 마감' : `마감 D-${daysLeft}`;
}

function buildAlert(post, target, judgement, extracted, today) {
  const amount = extracted?.maxAmountKrw ? `${extracted.supportType ?? ''} 최대 ${formatKrw(extracted.maxAmountKrw)}`.trim() : null;
  const headline = judgement ? `자격 ${judgement.verdict}` : '판정 보류';
  const failed = judgement?.checks.filter((c) => c.verdict !== VERDICT.PASS).map((c) => `${c.name}: ${c.reason}`) ?? [];

  return {
    title: [headline, describeDeadline(extracted?.applyEnd, today), amount].filter(Boolean).join(' · '),
    message: [post.title, `출처: ${target.name}`, ...failed, '※ 참고용입니다. 공고 원문을 확인하세요.'].join('\n'),
    url: post.url,
  };
}

/**
 * @param {{notifier: object, getProfile: () => object, getToday: () => string}} deps
 */
export function createAlertService({ notifier, getProfile, getToday }) {
  const log = [];

  async function handleNewPost(post, target) {
    const today = getToday();
    let extracted = null;
    let judgement = null;
    let error = null;
    try {
      extracted = await extractConditions(`공고명: ${post.title}\n${post.body}`, today);
      judgement = judge(getProfile(), extracted);
    } catch (cause) {
      error = cause.message; // 추출이 실패해도 "새 공고가 떴다"는 사실은 알린다
    }

    const alert = buildAlert(post, target, judgement, extracted, today);
    // 자격이 안 되는 공고는 휴대폰을 울리지 않고 로그에만 남긴다.
    const shouldNotify = judgement?.verdict !== VERDICT.FAIL;
    const deliveries = shouldNotify ? await notifier.send(alert) : [];

    log.unshift({
      at: new Date().toISOString(),
      source: target.name,
      post: { title: post.title, url: post.url },
      alert,
      verdict: judgement?.verdict ?? null,
      checks: judgement?.checks ?? [],
      extracted,
      deliveries,
      notified: shouldNotify,
      error,
    });
    log.length = Math.min(log.length, MAX_LOG);
  }

  return { handleNewPost, recent: () => log };
}
