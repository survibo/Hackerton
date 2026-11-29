// 알림 발송과 문구. 채널은 이메일(Gmail SMTP 또는 Resend)과 푸시(ntfy)다. 메일은 설정이 없으면 보내지 않고 알림 내역만 쌓인다.
import nodemailer, { type Transporter } from 'nodemailer';
import { APP_NAME } from '../shared/constants.js';
import { formatKrw } from '../shared/money.js';
import type { Notice } from '../shared/types.js';
import { daysBetween } from './domain/report.js';

const appUrl = () => process.env.APP_URL || 'http://localhost:5173';

let smtp: Transporter | null = null;
let warnedNoMailer = false;

/** 메일 계정(네이버·다음·Gmail 등)의 SMTP로 보낸다. 서버는 SMTP_HOST, 포트는 SMTP_PORT(기본 465). */
async function sendWithSmtp(host: string, user: string, password: string, to: string, subject: string, text: string): Promise<boolean> {
  if (!smtp) {
    const port = Number(process.env.SMTP_PORT) || 465;
    smtp = nodemailer.createTransport({
      host,
      port,
      secure: port === 465, // 587은 STARTTLS
      auth: { user, pass: password.replace(/\s+/g, '') }, // 앱 비밀번호를 띄어 보여 주는 곳이 있다
      connectionTimeout: 10_000,
      socketTimeout: 10_000,
    });
  }
  // 네이버·다음은 로그인한 계정과 다른 주소로 보내면 거절하므로, 보내는 주소는 계정 주소다.
  await smtp.sendMail({ from: { name: APP_NAME, address: user }, to, subject, text });
  return true;
}

async function sendWithResend(apiKey: string, from: string, to: string, subject: string, text: string): Promise<boolean> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ from, to, subject, text }),
  });
  if (!response.ok) console.error(`메일 발송 실패 ${response.status}: ${(await response.text()).slice(0, 200)}`);
  return response.ok;
}

/**
 * SMTP_HOST·SMTP_USER·SMTP_PASSWORD가 있으면 그 메일 계정으로, 없고 RESEND_API_KEY·MAIL_FROM이 있으면 Resend로 보낸다.
 * @returns 실제로 보냈으면 true
 */
export async function sendEmail(to: string, subject: string, lines: string[]): Promise<boolean> {
  const { SMTP_HOST, SMTP_USER, SMTP_PASSWORD, RESEND_API_KEY, MAIL_FROM } = process.env;
  const text = [...lines, '', `알림 설정: ${appUrl()}/settings`].join('\n');
  try {
    if (SMTP_HOST && SMTP_USER && SMTP_PASSWORD) return await sendWithSmtp(SMTP_HOST, SMTP_USER, SMTP_PASSWORD, to, subject, text);
    if (RESEND_API_KEY && MAIL_FROM) return await sendWithResend(RESEND_API_KEY, MAIL_FROM, to, subject, text);
    if (!warnedNoMailer) console.warn('메일 설정(SMTP_HOST·SMTP_USER·SMTP_PASSWORD)이 없어 메일을 보내지 않습니다.');
    warnedNoMailer = true;
    return false;
  } catch (error) {
    console.error('메일 발송 실패:', error);
    return false;
  }
}

const ntfyUrl = () => (process.env.NTFY_URL || 'https://ntfy.sh').replace(/\/+$/, '');

/** 구독 화면에 보여줄 주소. 앱에서는 이 주소의 토픽을 구독한다. */
export const pushSubscribeUrl = (topic: string) => `${ntfyUrl()}/${topic}`;

/**
 * 계정 전용 토픽으로 푸시를 보낸다. 누르면 url이 열린다.
 * 토픽은 제3자 서버를 지나가므로 회사 정보는 싣지 않는다.
 * @returns 실제로 보냈으면 true
 */
export async function sendPush(topic: string, title: string, message: string, url?: string): Promise<boolean> {
  try {
    const response = await fetch(ntfyUrl(), {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ topic, title, message, ...(url ? { click: url } : {}) }),
    });
    if (!response.ok) console.error(`푸시 발송 실패 ${response.status}: ${(await response.text()).slice(0, 200)}`);
    return response.ok;
  } catch (error) {
    console.error('푸시 발송 실패:', error);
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
