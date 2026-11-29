import { SUPPORT_TYPE } from '../../shared/constants.js';
import { formatKrw } from '../../shared/money.js';
import type { SupportType } from '../../shared/types.js';

export { formatKrw };

/** 남은 날 → "D-7", "오늘 마감", "12일 전 마감" */
export function formatDday(daysLeft: number): string {
  if (daysLeft > 0) return `D-${daysLeft}`;
  if (daysLeft === 0) return '오늘 마감';
  return `${-daysLeft}일 전 마감`;
}

/** "보조금 최대 5,000만 원", 금액을 모르면 유형만. 둘 다 없으면 null */
export function formatSupport(supportType: SupportType | null, maxAmountKrw: number | null): string | null {
  if (maxAmountKrw) return `${supportType ?? '지원'} 최대 ${formatKrw(maxAmountKrw)}`;
  if (!supportType) return null;
  return supportType === SUPPORT_TYPE.NON_CASH ? '교육·공간 등 비현금 지원' : `${supportType} (금액 미확인)`;
}

/** "2026-11-29" → "11월 29일" */
export function formatDate(isoDate: string | null): string {
  if (!isoDate) return '-';
  const [, month, day] = isoDate.slice(0, 10).split('-');
  return `${Number(month)}월 ${Number(day)}일`;
}

/** ISO 시각 → "방금", "5분 전", "3시간 전", "2일 전", 그 이상은 날짜 */
export function formatAgo(iso: string | null): string {
  if (!iso) return '아직 없음';
  const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return '방금';
  if (minutes < 60) return `${minutes}분 전`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}시간 전`;
  if (minutes < 60 * 24 * 7) return `${Math.floor(minutes / (60 * 24))}일 전`;
  return new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
}

export const windowLabel = (days: number) => (days >= 365 ? '최근 1년' : `최근 ${days}일`);
