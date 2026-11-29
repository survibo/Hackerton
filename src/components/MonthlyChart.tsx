// 마감 월별 놓친 보조금. 확정 위에 조건부를 쌓아 올린다.
import type { Report } from '../../shared/types.js';
import { formatKrw } from '../lib/format.js';

export function MonthlyChart({ monthly }: { monthly: Report['monthly'] }) {
  const peak = Math.max(...monthly.map((entry) => entry.confirmedKrw + entry.conditionalKrw), 0);
  if (peak === 0) return <p className="py-8 text-center text-sm text-muted">이 기간에 금액이 확인된 놓친 보조금이 없습니다.</p>;

  const percent = (amount: number) => `${(amount / peak) * 100}%`;
  return (
    <div>
      <div className="flex h-36 items-end gap-1.5 sm:gap-3">
        {monthly.map(({ month, confirmedKrw, conditionalKrw }) => {
          const total = confirmedKrw + conditionalKrw;
          return (
            <div key={month} className="group relative flex h-full flex-1 flex-col justify-end"
              title={`${month} · 확정 ${formatKrw(confirmedKrw)} · 조건부 ${formatKrw(conditionalKrw)}`}>
              {total > 0 && (
                <span className="pointer-events-none absolute -top-5 left-1/2 hidden -translate-x-1/2 whitespace-nowrap z-10 rounded-md bg-ink px-2 py-1 text-[11px] font-medium tabular-nums text-white group-hover:block">
                  {formatKrw(total)}
                </span>
              )}
              <div className="rounded-t-md bg-brand-200" style={{ height: percent(conditionalKrw) }} />
              <div className={`bg-brand-600 ${conditionalKrw ? '' : 'rounded-t-md'}`} style={{ height: percent(confirmedKrw) }} />
              {total === 0 && <div className="h-1 rounded-full bg-fill" />}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-1.5 sm:gap-3">
        {monthly.map(({ month }) => (
          <span key={month} className="flex-1 text-center text-[11px] tabular-nums text-faint">{Number(month.slice(5))}월</span>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-brand-600" /> 모든 조건 충족</span>
        <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-brand-200" /> 추가 요건 하나만 미확인</span>
      </div>
    </div>
  );
}
