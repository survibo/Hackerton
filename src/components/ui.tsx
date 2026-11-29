// 작은 공용 조각: 배지, 선택 버튼, 창, 로딩, 오류, 빈 상태.
import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { VERDICT } from '../../shared/constants.js';
import type { Verdict } from '../../shared/types.js';
import { useAuth } from '../lib/auth.js';
import { useToast } from '../lib/toast.js';

const VERDICT_STYLE: Record<Verdict, string> = {
  [VERDICT.PASS]: 'bg-emerald-50 text-emerald-700',
  [VERDICT.UNKNOWN]: 'bg-amber-50 text-amber-800',
  [VERDICT.FAIL]: 'bg-fill text-muted',
};

export function VerdictBadge({ verdict, prefix = '' }: { verdict: Verdict | null; prefix?: string }) {
  return (
    <span className={`whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold leading-none ${verdict ? VERDICT_STYLE[verdict] : 'bg-fill text-muted'}`}>
      {verdict ? `${prefix}${verdict}` : '판정 보류'}
    </span>
  );
}

interface Option<T> { value: T; label: string; count?: number }

/** 둘셋 중 하나를 고르는 버튼 묶음. dark는 어두운 바탕 위에 놓을 때. */
export function Segmented<T extends string | number>({ options, value, onChange, label, dark = false, full = false }: {
  options: Option<T>[]; value: T; onChange: (value: T) => void; label: string; dark?: boolean; full?: boolean;
}) {
  return (
    <div className={`${full ? 'flex' : 'inline-flex'} rounded-xl p-1 ${dark ? 'bg-white/10' : 'bg-fill'}`} role="group" aria-label={label}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button key={option.value} type="button" aria-pressed={selected} onClick={() => onChange(option.value)}
            className={`${full ? 'flex-1' : ''} whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
              selected ? 'bg-white text-ink shadow-card' : dark ? 'text-white/70 hover:text-white' : 'text-muted hover:text-ink'}`}>
            {option.label}
            {option.count !== undefined && <span className={`ml-1.5 tabular-nums ${selected ? 'text-brand-600' : 'text-faint'}`}>{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** 여러 개 중 하나를 고르는 알약 버튼 줄. 좁은 화면에서는 옆으로 넘긴다. */
export function Chips<T extends string>({ options, value, onChange, label }: {
  options: Option<T>[]; value: T; onChange: (value: T) => void; label: string;
}) {
  // 좁은 화면에서는 줄이 옆으로 넘친다. 고른 칩이 밖에 있으면 (다른 화면에서 링크로 들어왔을 때) 보이게 옮긴다.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = row.current;
    const chip = container?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!container || !chip) return;
    const left = chip.offsetLeft - container.offsetLeft;
    if (left < container.scrollLeft || left + chip.offsetWidth > container.scrollLeft + container.clientWidth) {
      container.scrollTo({ left: left - (container.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' });
    }
  }, [value, options]); // 건수가 늦게 채워지면 칩 너비가 바뀐다

  return (
    <div ref={row} className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]" role="group" aria-label={label}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button key={option.value} type="button" aria-pressed={selected} onClick={() => onChange(option.value)}
            className={`shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold transition-colors ${selected ? 'bg-ink text-white' : 'bg-white text-muted shadow-card hover:text-ink'}`}>
            {option.label}
            {option.count !== undefined && <span className={`ml-1.5 tabular-nums ${selected ? 'text-white/70' : 'text-faint'}`}>{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** 가운데 뜨는 창. 좁은 화면에서는 아래에서 올라온다. Esc와 바깥을 눌러 닫는다. */
export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => event.stopPropagation()}
        className="animate-rise flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-pop sm:max-w-lg sm:rounded-3xl">
        <div className="flex items-center justify-between px-6 pb-2 pt-5">
          <h2 className="text-lg font-bold">{title}</h2>
          <button className="-mr-2 grid size-9 place-items-center rounded-full text-muted hover:bg-fill" onClick={onClose} aria-label="닫기"><X className="size-5" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">{children}</div>
        {footer && <div className="border-t border-line px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}

export function Toaster() {
  const message = useToast();
  if (!message) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 sm:bottom-8" role="status">
      <p className="animate-rise rounded-full bg-ink px-5 py-3 text-sm font-medium text-white shadow-pop">{message}</p>
    </div>
  );
}

export function Spinner({ label = '불러오는 중' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted" role="status">
      <span className="size-4 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
      {label}
    </div>
  );
}

/** 공고 카드 자리에 놓는 뼈대 */
export function CardSkeletons({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="불러오는 중">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="card space-y-3 p-5">
          <div className="skeleton h-5 w-28" />
          <div className="skeleton h-5 w-4/5" />
          <div className="skeleton h-4 w-2/5" />
        </div>
      ))}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="card flex flex-col items-center gap-4 px-6 py-12 text-center" role="alert">
      <p className="text-[15px] font-medium text-ink">{error instanceof Error ? error.message : '문제가 생겼습니다.'}</p>
      {onRetry && <button className="btn-ghost btn-sm" onClick={onRetry}>다시 시도</button>}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card px-6 py-14 text-center">
      <p className="text-[15px] font-semibold text-ink">{title}</p>
      {children && <div className="mt-1.5 text-sm leading-relaxed text-muted">{children}</div>}
    </div>
  );
}

/** 로그인해야 쓰는 화면에 비로그인으로 들어왔을 때 */
export function LoginRequired({ title, children }: { title: string; children: ReactNode }) {
  const { enabled, openAuth } = useAuth();
  return (
    <EmptyState title={title}>
      <p>{children}</p>
      {enabled
        ? <button className="btn-primary mt-5" onClick={openAuth}>로그인 / 회원가입</button>
        : <p className="mt-2">이 환경에는 로그인이 설정되어 있지 않습니다.</p>}
    </EmptyState>
  );
}

export function PageHeader({ title, description, children }: { title: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {children}
    </div>
  );
}
