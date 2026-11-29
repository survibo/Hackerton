// 알림 내역과 감시 중인 출처.
import { Link } from 'react-router';
import { ChevronDown, ExternalLink, Mail } from 'lucide-react';
import { VERDICT } from '../../shared/constants.js';
import type { AlertEntry, SourceStatus } from '../../shared/types.js';
import { CardSkeletons, EmptyState, ErrorState, LoginRequired, PageHeader, Spinner, VerdictBadge } from '../components/ui.js';
import { useAuth } from '../lib/auth.js';
import { formatAgo } from '../lib/format.js';
import { useAlerts, useMe } from '../lib/queries.js';

function AlertRow({ alert }: { alert: AlertEntry }) {
  const open = alert.checks.filter((check) => check.verdict !== VERDICT.PASS && check.reason);
  return (
    <li>
      <a href={alert.url} target="_blank" rel="noreferrer" className="block px-5 py-4 transition-colors hover:bg-surface">
        <div className="flex flex-wrap items-center gap-2">
          <VerdictBadge verdict={alert.verdict} prefix="자격 " />
          {alert.notified && <span className="inline-flex items-center gap-1 text-xs text-faint"><Mail className="size-3.5" /> 메일 보냄</span>}
          <span className="ml-auto text-xs tabular-nums text-faint">{formatAgo(alert.at)}</span>
        </div>
        <p className="mt-2.5 text-[15px] font-bold leading-snug">{alert.noticeTitle} <ExternalLink className="mb-0.5 inline size-3.5 text-faint" /></p>
        <p className="mt-1 text-sm text-body">{alert.headline}</p>
        {open.length > 0 && (
          <ul className="mt-2 space-y-0.5 text-[13px] text-muted">
            {open.map((check) => <li key={check.name}><span className="font-medium">{check.name}</span> — {check.reason}</li>)}
          </ul>
        )}
        <p className="mt-2 text-xs text-faint">{alert.source}</p>
      </a>
    </li>
  );
}

function SourceRow({ source }: { source: SourceStatus }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span className={`size-2 shrink-0 rounded-full ${source.lastError ? 'bg-red-500' : source.lastCheckedAt ? 'bg-emerald-500' : 'bg-line'}`} />
      <span className="min-w-0 flex-1">
        <a href={source.url} target="_blank" rel="noreferrer" className="line-clamp-1 text-sm text-body hover:underline">{source.name}</a>
        {source.lastError && <span className="line-clamp-1 text-xs text-red-600">{source.lastError}</span>}
      </span>
      <span className="shrink-0 text-xs tabular-nums text-faint">{formatAgo(source.lastCheckedAt)}</span>
    </li>
  );
}

export function Alerts() {
  const { userId, loading } = useAuth();
  const alerts = useAlerts();
  const me = useMe();

  if (loading) return <Spinner />;
  if (!userId) {
    return (
      <>
        <PageHeader title="알림" />
        <LoginRequired title="자격이 되는 새 공고를 먼저 받아 보세요">로그인하면 새 공고가 올라올 때마다 내 조건으로 판정해서 알려드립니다.</LoginRequired>
      </>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader title="알림" description="새 공고 중 자격이 되거나 확인이 필요한 것만 모았습니다." />

      {me.data && (
        <p className="card flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-sm">
          <span className="flex items-center gap-2 text-body">
            <Mail className="size-4 text-faint" /> 이메일 알림 {me.data.plan === 'paid'
              ? <strong className={me.data.notifyEmail ? 'text-brand-600' : 'text-muted'}>{me.data.notifyEmail ? '켜짐' : '꺼짐'}</strong>
              : <strong className="text-muted">유료 플랜 전용</strong>}
          </span>
          {me.data.plan === 'paid' ? <Link to="/settings" className="link">설정</Link> : <Link to="/pricing" className="link">유료 플랜 보기</Link>}
        </p>
      )}

      {!alerts.data ? (
        alerts.isError ? <ErrorState error={alerts.error} onRetry={() => alerts.refetch()} /> : <CardSkeletons />
      ) : (
        <>
          {alerts.data.alerts.length === 0 ? (
            <EmptyState title="아직 알림이 없습니다">새 공고가 올라오면 여기에 쌓입니다.</EmptyState>
          ) : (
            <ul className="card divide-y divide-line overflow-hidden">{alerts.data.alerts.map((alert) => <AlertRow key={alert.id} alert={alert} />)}</ul>
          )}

          <details className="card group px-5">
            <summary className="flex items-center justify-between py-4 text-[15px] font-semibold">
              살펴보는 출처 {alerts.data.sources.length}곳
              <ChevronDown className="size-4 text-faint transition-transform group-open:rotate-180" />
            </summary>
            <p className="text-[13px] text-faint">오른쪽은 마지막으로 확인한 때입니다.</p>
            <ul className="divide-y divide-line pb-3 pt-1">{alerts.data.sources.map((source) => <SourceRow key={source.id} source={source} />)}</ul>
          </details>
        </>
      )}
    </div>
  );
}
