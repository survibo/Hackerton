// 그로블 결제 웹훅: 서명을 확인하고, 결제창 주소에 붙여 보낸 참조값(ref = 계정 id)을 꺼낸다.
// 서명은 HMAC-SHA256("{timestamp}.{원문}") 의 hex 값이고, 시각이 5분 넘게 어긋나면 받지 않는다.
import { createHmac, timingSafeEqual } from 'node:crypto';

const TOLERANCE_MS = 5 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 초, 밀리초, ISO 문자열 어느 쪽이든 밀리초로 바꾼다. */
function toMillis(timestamp: string): number {
  const number = Number(timestamp);
  if (Number.isFinite(number)) return number < 1e12 ? number * 1000 : number;
  return Date.parse(timestamp);
}

export function verifySignature(secret: string, timestamp: string | undefined, raw: string, signatures: (string | undefined)[], now = Date.now()): boolean {
  if (!timestamp || !(Math.abs(now - toMillis(timestamp)) <= TOLERANCE_MS)) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest('hex'));
  return signatures.some((signature) => {
    const given = Buffer.from((signature ?? '').trim().toLowerCase().replace(/^sha256=/, ''));
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** 본문 어디에 있든 그 이름의 문자열 값을 찾는다 (필드가 data 안에 싸여 올 수 있다). */
function findString(value: unknown, key: string, depth = 0): string | null {
  if (!value || typeof value !== 'object' || depth > 4) return null;
  const record = value as Record<string, unknown>;
  if (typeof record[key] === 'string') return record[key] as string;
  for (const child of Object.values(record)) {
    const found = findString(child, key, depth + 1);
    if (found) return found;
  }
  return null;
}

export interface GrobleEvent {
  /** payment.completed | payment.refunded | payment.cancel_requested … */
  type: string | null;
  /** 결제창 주소의 ref로 보낸 계정 id. 형식이 맞지 않으면 null. 환불 알림에는 실려 오지 않는다. */
  userId: string | null;
  /** 그로블 결제 번호. 환불 알림은 이 번호로 계정을 찾는다. */
  merchantUid: string | null;
  /** 일부만 환불한 경우 */
  partialRefund: boolean;
}

/** 본문: { id, type, data: { object: { merchantUid, sellerReference, refund: { partialRefund }, … } } } */
export function parseEvent(body: unknown): GrobleEvent {
  const event = (body ?? {}) as { type?: unknown; data?: { object?: { refund?: { partialRefund?: unknown } } } };
  const reference = findString(event.data, 'sellerReference');
  return {
    type: typeof event.type === 'string' ? event.type : null,
    userId: reference && UUID.test(reference) ? reference : null,
    merchantUid: findString(event.data, 'merchantUid'),
    partialRefund: event.data?.object?.refund?.partialRefund === true,
  };
}
