// 알림 발송과 문구. 채널은 이메일(Resend) 하나다. 키가 없으면 보내지 않고 알림 내역만 쌓인다.
import { formatKrw } from '../shared/money.js';
import type { Notice } from '../shared/types.js';
import { daysBetween } from './domain/report.js';

const appUrl = () => process.env.APP_URL || 'http://localhost:5173';

/** @returns 실제로 보냈으면 true */
export async function sendEmail(to: string, subject: string, lines: string[]): Promise<boolean> {
  const { RESEND_API_KEY: apiKey, MAIL_FROM: from } = process.env;
  if (!apiKey || !from) return false;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ from, to, subject, text: [...lines, '', `알림 설정: ${appUrl()}/my`].join('\n') }),
    });
    if (!response.ok) console.error(`메일 발송 실패 ${response.status}: ${(await response.text()).slice(0, 200)}`);
    return response.ok;
  } catch (error) {
    console.error('메일 발송 실패:', error);
    return false;
  }
}

export function describeDeadline(applyEnd: string | null, today: string): string {
  if (!applyEnd) return '마감일 확인 필요';
  const daysLeft = daysBetween(today, applyEnd);
  if (daysLeft < 0) return '이미 마감';
  return daysLeft === 0 ? '오늘 마감' : `마감 D-${daysLeft}`;
}

/** 예: "보조금 최대 5,000만 원". 금액을 모르면 null */
export const describeAmount = (notice: Notice) =>
  (notice.maxAmountKrw ? `${notice.supportType ?? ''} 최대 ${formatKrw(notice.maxAmountKrw)}`.trim() : null);

export const DISCLAIMER = '※ 자격 판정은 참고용입니다. 최종 확인은 공고 원문으로 해 주세요.';
