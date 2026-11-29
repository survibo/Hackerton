/** 원 단위 금액을 "3억 5,000만 원" 형태로 바꾼다. */
export function formatKrw(amount: number | null | undefined): string {
  if (!amount) return '0원';
  const eok = Math.floor(amount / 100_000_000);
  const man = Math.round((amount % 100_000_000) / 10_000);
  const parts: string[] = [];
  if (eok) parts.push(`${eok.toLocaleString('ko-KR')}억`);
  if (man) parts.push(`${man.toLocaleString('ko-KR')}만`);
  return parts.length ? `${parts.join(' ')} 원` : `${amount.toLocaleString('ko-KR')}원`;
}
