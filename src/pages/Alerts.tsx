// 알림 내역과 감시 중인 출처.
import { Mail } from 'lucide-react';
import { VERDICT } from '../../shared/constants.js';
import type { AlertEntry, SourceStatus } from '../../shared/types.js';
import { EmptyState, ErrorState, LoginRequired, PageHeader, Spinner, VerdictBadge } from '../components/ui.js';
import { useAuth } from '../lib/auth.js';
import { formatAgo } from '../lib/format.js';
import { useAlerts } from '../lib/queries.js';

function AlertRow({ alert }: { alert: AlertEntry }) {
  const open = alert.checks.filter((check) => check.verdict !== VERDICT.PASS && check.reason);
  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center gap-1.5">
        <VerdictBadge verdict={alert.verdict} prefix="자격 " />
        {alert.notified && <span className="inline-flex items-center gap-1 text-xs text-muted"><Mail className="size-3.5" /> 메일 발송</span>}
        <span className="ml-auto text-xs tabular-nums text-muted">{formatAgo(alert.at)}</span>
      </div>
      <a href={alert.url} target="_blank" rel="noreferrer" className="mt-2 block text-sm font-semibold leading-snug hover:text-brand-700 hover:underline">
        {alert.noticeTitle}
      </a>
      <p className="mt-1 text-sm text-ink">{alert.headline}</p>
      <p className="mt-0.5 text-xs text-muted">{alert.source}</p>
      {open.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-muted">
          {open.map((check) => <li key={check.name}>{check.name}: {check.reason}</li>)}
        </ul>
      )}
    </li>
  );
}

function SourceRow({ source }: { source: SourceStatus }) {
  return (
    <li className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
      <span className={`size-2 shrink-0 rounded-full ${source.lastError ? 'bg-red-500' : source.lastCheckedAt ? 'bg-emerald-500' : 'bg-slate-300'}`} />
      <span className="min-w-0 flex-1">
        <a href={source.url} target="_blank" rel="noreferrer" className="line-clamp-1 text-sm hover:underline">{source.name}</a>
        {source.lastError && <span className="line-clamp-1 text-xs text-red-600">{source.lastError}</span>}
      </span>
      <span className="shrink-0 text-xs tabular-nums text-muted">{formatAgo(source.lastCheckedAt)}</span>
    </li>
  );
}

export function Alerts() {
  const { userId, loading } = useAuth();
  const alerts = useAlerts();

  if (loading) return <Spinner />;
  if (!userId) return <><PageHeader title="알림" /><LoginRequired what="새 공고 알림을 받으려면" /></>;
  if (!alerts.data) return alerts.isError ? <ErrorState error={alerts.error} onRetry={() => alerts.refetch()} /> : <Spinner />;

  const { alerts: entries, sources } = alerts.data;
  return (
    <div>
      <PageHeader title="알림" description="새 공고가 올라오면 내 회사 정보로 자격을 판정해, 자격이 되거나 확인이 필요한 공고만 알려드립니다." />
      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <section>
          {entries.length === 0 ? (
            <EmptyState title="아직 알림이 없습니다">새 공고가 올라오면 여기에 쌓입니다.</EmptyState>
          ) : (
            <ul className="card divide-y divide-line">{entries.map((alert) => <AlertRow key={alert.id} alert={alert} />)}</ul>
          )}
        </section>
        <aside className="card h-fit overflow-hidden">
          <h2 className="px-4 pt-4 text-base font-bold sm:px-5">살펴보는 출처</h2>
          <p className="px-4 pb-2 pt-0.5 text-xs text-muted sm:px-5">오른쪽은 마지막으로 확인한 때입니다.</p>
          <ul className="divide-y divide-line">{sources.map((source) => <SourceRow key={source.id} source={source} />)}</ul>
        </aside>
      </div>
    </div>
  );
}
