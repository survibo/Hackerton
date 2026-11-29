// 내 공고: 담은 공고, 회사 사실, 알림 설정.
import { Link } from 'react-router';
import { FactsEditor } from '../components/Conditions.js';
import { NoticeCard } from '../components/NoticeCard.js';
import { EmptyState, ErrorState, LoginRequired, PageHeader, Spinner } from '../components/ui.js';
import { useAuth } from '../lib/auth.js';
import { useMe, useUpdateMe } from '../lib/queries.js';
import { useSettings, useSettingsReport } from '../lib/settings.js';

function CompanyFacts() {
  const { facts, setFacts } = useSettings();
  return (
    <section className="card p-5">
      <h2 className="text-base font-bold">추가 조건</h2>
      <p className="mb-4 mt-0.5 text-sm text-muted">한 번 답해 두면 여러 공고의 추가 조건이 자동으로 확인됩니다. 모르는 항목은 그대로 두세요.</p>
      <FactsEditor facts={facts} onChange={setFacts} wide />
    </section>
  );
}

function NotifySetting({ email, notifyEmail }: { email: string | null; notifyEmail: boolean }) {
  const update = useUpdateMe();
  return (
    <section className="card flex flex-wrap items-center justify-between gap-3 p-5">
      <div>
        <h2 className="text-base font-bold">이메일 알림</h2>
        <p className="mt-0.5 text-sm text-muted">자격이 되는 새 공고와, 담은 공고의 마감 7일 전·1일 전에 {email ?? '가입한 이메일'}로 알려드립니다.</p>
      </div>
      <button role="switch" aria-checked={notifyEmail} aria-label="이메일 알림" disabled={update.isPending}
        onClick={() => update.mutate({ notifyEmail: !notifyEmail })}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${notifyEmail ? 'bg-brand-600' : 'bg-slate-300'}`}>
        <span className={`absolute top-1 size-5 rounded-full bg-white transition-all ${notifyEmail ? 'left-6' : 'left-1'}`} />
      </button>
    </section>
  );
}

export function My() {
  const { userId, loading } = useAuth();
  const me = useMe();
  const report = useSettingsReport('summary');

  if (loading) return <Spinner />;
  if (!userId) return <><PageHeader title="내 공고" /><LoginRequired what="담은 공고와 회사 정보를 보려면" /></>;

  const tracked = report.data?.tracked;
  return (
    <div className="space-y-5">
      <PageHeader title="내 공고" description="담아 둔 공고의 진행 상태를 관리합니다. '관심' 상태인 공고는 마감 전에 다시 알려드립니다." />

      <section className="space-y-3">
        {!tracked ? (
          report.isError ? <ErrorState error={report.error} onRetry={() => report.refetch()} /> : <Spinner />
        ) : tracked.length === 0 ? (
          <EmptyState title="아직 담은 공고가 없습니다">
            <Link to="/notices" className="text-brand-600 underline">공고 목록</Link>에서 관심 있는 공고를 담아 보세요.
          </EmptyState>
        ) : tracked.map((item) => <NoticeCard key={item.notice.id} item={item} trackStatus={item.status} />)}
      </section>

      {me.data ? (
        <>
          <CompanyFacts />
          <NotifySetting email={me.data.email} notifyEmail={me.data.notifyEmail} />
        </>
      ) : me.isError ? <ErrorState error={me.error} onRetry={() => me.refetch()} /> : null}
    </div>
  );
}
