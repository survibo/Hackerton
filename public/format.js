// 화면 공통 표기 도우미.

export const $ = (selector) => document.querySelector(selector);

export const escapeHtml = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export const count = (number) => number.toLocaleString('ko-KR');

/** 1억 2,000만 원 형태. 만 원 미만은 반올림한다. */
export function formatKrw(amount) {
  if (!amount) return '0원';
  const rounded = Math.round(amount / 10_000);
  const eok = Math.floor(rounded / 10_000);
  const man = rounded % 10_000;
  const parts = [];
  if (eok) parts.push(`${count(eok)}억`);
  if (man) parts.push(`${count(man)}만`);
  return `${parts.join(' ')} 원`;
}

/** 차트 축처럼 좁은 자리에 쓰는 짧은 표기: 1.2억, 3,000만. */
export function formatKrwShort(amount) {
  if (amount >= 100_000_000) return `${(amount / 100_000_000).toFixed(1).replace(/\.0$/, '')}억`;
  return `${count(Math.round(amount / 10_000))}만`;
}

export const WINDOW_LABEL = { 30: '최근 30일', 90: '최근 90일', 365: '최근 1년' };
export const windowLabel = (days) => WINDOW_LABEL[days] ?? `최근 ${days}일`;

/**
 * 화면 일부를 바꿀 때 툭 바뀌지 않고 부드럽게 넘어가게 한다. 지원하지 않는 브라우저에서는 그냥 바꾼다.
 * @param change 화면을 고치는 함수
 */
export function smooth(change) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
  const root = document.documentElement;
  root.classList.add('in-page');
  const transition = document.startViewTransition(change);
  transition.ready.catch(() => {}); // 전환이 건너뛰어져도 화면은 이미 바뀌어 있다
  transition.finished.catch(() => {}).finally(() => root.classList.remove('in-page'));
}
