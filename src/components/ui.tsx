// 작은 공용 조각: 배지, 로딩, 오류, 빈 상태.
import type { ReactNode } from 'react';
import { VERDICT } from '../../shared/constants.js';
import type { Verdict } from '../../shared/types.js';
import { useAuth } from '../lib/auth.js';

const VERDICT_STYLE: Record<Verdict, string> = {
  [VERDICT.PASS]: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  [VERDICT.UNKNOWN]: 'bg-amber-50 text-amber-800 ring-amber-200',
  [VERDICT.FAIL]: 'bg-slate-100 text-slate-600 ring-slate-200',
};

export function VerdictBadge({ verdict, prefix = '' }: { verdict: Verdict | null; prefix?: string }) {
  if (!verdict) return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">판정 보류</span>;
  return (
    <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${VERDICT_STYLE[verdict]}`}>
      {prefix}{verdict}
    </span>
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

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-12 text-center" role="alert">
      <p className="text-sm font-medium text-ink">{error instanceof Error ? error.message : '문제가 생겼습니다.'}</p>
      {onRetry && <button className="btn-ghost" onClick={onRetry}>다시 시도</button>}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card px-6 py-12 text-center">
      <p className="text-sm font-semibold text-ink">{title}</p>
      {children && <div className="mt-1.5 text-sm text-muted">{children}</div>}
    </div>
  );
}

/** 로그인해야 쓰는 화면에 비로그인으로 들어왔을 때 */
export function LoginRequired({ what }: { what: string }) {
  const { enabled, openAuth } = useAuth();
  return (
    <EmptyState title={`${what} 로그인이 필요합니다`}>
      {enabled
        ? <button className="btn-primary mt-3" onClick={openAuth}>로그인 / 회원가입</button>
        : '이 환경에는 로그인이 설정되어 있지 않습니다.'}
    </EmptyState>
  );
}

export function PageHeader({ title, description, children }: { title: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {children}
    </div>
  );
}
