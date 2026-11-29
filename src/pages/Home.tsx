// 첫 화면: 자격이 됐는데 놓친 지원금이 얼마인지.
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { DEADLINE_KIND } from '../../shared/constants.js';
import type { DeadlineEntry, HeadlineBrief, ReportItem, ReportResponse } from '../../shared/types.js';
import { MonthlyChart } from '../components/MonthlyChart.js';
import { ProfileForm } from '../components/ProfileForm.js';
import { WindowPicker } from '../components/WindowPicker.js';
import { ErrorState, Spinner, VerdictBadge } from '../components/ui.js';
import { useAuth } from '../lib/auth.js';
import { formatDate, formatDday, formatKrw, formatSupport, windowLabel } from '../lib/format.js';
import { useMe, useMeta, useReport } from '../lib/queries.js';
import { useSettings } from '../lib/settings.js';

const KIND_LABEL = {
  [DEADLINE_KIND.TRACKED]: '담은 공고',
  [DEADLINE_KIND.OPEN]: '신청 가능',
  [DEADLINE_KIND.CHECK]: '조건 확인 필요',
};

function Brief({ label, brief }: { label: string; brief?: HeadlineBrief }) {
  if (!brief) return null;
  return (
    <a href={brief.url} target="_blank" rel="noreferrer" className="block rounded-xl bg-white/10 px-4 py-3 hover:bg-white/15">
      <p className="text-xs text-brand-100">{label} · {brief.daysAgo}일 전 마감</p>
      <p className="mt-0.5 line-clamp-1 text-sm font-medium text-white">{brief.title}</p>
      <p className="mt-0.5 text-sm font-semibold tabular-nums text-white">{formatKrw(brief.amountKrw)}</p>
    </a>
  );
}

function Headline({ report }: { report: ReportResponse }) {
  const { headline, windowDays, scanned } = report;
  const nothing = headline.maxKrw === 0;
  return (
    <section className="rounded-2xl bg-brand-900 p-6 text-white sm:p-8">
      <p className="text-sm font-medium text-brand-100">{windowLabel(windowDays)} 동안 자격이 됐는데 놓친 지원금</p>
      <p className="mt-2 text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">{formatKrw(headline.confirmedKrw)}</p>
      <p className="mt-2 text-sm text-brand-100">
        {nothing
          ? '이 기간에는 금액이 확인된 놓친 보조금이 없습니다. 기간을 넓히거나 회사 정보를 바꿔 보세요.'
          : <>모든 조건을 충족한 보조금 {headline.confirmedCount}건의 합계입니다.
            {headline.maxKrw > headline.confirmedKrw && <> 추가 요건 하나만 맞았다면 <strong className="font-semibold text-white">최대 {formatKrw(headline.maxKrw)}</strong> ({headline.maxCount}건).</>}</>}
      </p>
      {!nothing && (
        <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
          <Brief label="가장 큰 금액" brief={headline.biggest} />
          <Brief label="가장 최근" brief={headline.latest} />
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Link to="/notices" className="btn bg-white text-brand-900 hover:bg-brand-50">
          공고별 내역 보기 <ArrowRight className="size-4" />
        </Link>
        <span className="text-xs text-brand-200">공고 {scanned.toLocaleString('ko-KR')}건을 판정했습니다 · 기준일 {formatDate(report.asOf)}</span>
      </div>
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card px-4 py-3.5">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

function OpenRow({ item }: { item: ReportItem }) {
  const { notice, daysLeft, verdict } = item;
  return (
    <li>
      <a href={notice.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-4 py-3 hover:bg-surface sm:px-5">
        <span className={`w-14 shrink-0 text-sm font-bold tabular-nums ${daysLeft <= 7 ? 'text-red-600' : 'text-brand-700'}`}>{formatDday(daysLeft)}</span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-1 text-sm font-medium">{notice.title}</span>
          <span className="text-xs text-muted">{[notice.source, formatSupport(notice.supportType, notice.maxAmountKrw)].filter(Boolean).join(' · ')}</span>
        </span>
        <VerdictBadge verdict={verdict} />
      </a>
    </li>
  );
}

function DeadlineRow({ entry }: { entry: DeadlineEntry }) {
  return (
    <li>
      <a href={entry.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-4 py-3 hover:bg-surface sm:px-5">
        <span className={`w-14 shrink-0 text-sm font-bold tabular-nums ${entry.daysLeft < 0 ? 'text-muted' : entry.daysLeft <= 7 ? 'text-red-600' : 'text-brand-700'}`}>
          {entry.daysLeft < 0 ? '마감' : formatDday(entry.daysLeft)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-1 text-sm font-medium">{entry.title}</span>
          <span className="text-xs text-muted">
            {[formatDate(entry.applyEnd), entry.status ?? KIND_LABEL[entry.kind], formatSupport(entry.supportType, entry.maxAmountKrw)].filter(Boolean).join(' · ')}
          </span>
        </span>
      </a>
    </li>
  );
}

function Panel({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="card overflow-hidden">
      <div className="flex items-center justify-between px-4 pt-4 sm:px-5">
        <h2 className="text-base font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const MAX_DEADLINES = 6;

export function Home() {
  const { userId, enabled, openAuth } = useAuth();
  const { profile, setProfile, windowDays } = useSettings();
  const report = useReport(profile, windowDays, 'summary');
  const meta = useMeta();
  const me = useMe();
  const data = report.data;
  const upcoming = data?.deadlines.filter((entry) => entry.daysLeft >= 0).slice(0, MAX_DEADLINES) ?? [];
  const moreLink = <Link to="/notices" className="text-sm font-medium text-brand-600 hover:underline">전체 보기</Link>;

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <div className={`min-w-0 transition-opacity ${report.isPlaceholderData ? 'opacity-60' : ''}`}>
          {data ? <Headline report={data} />
            : report.isError ? <ErrorState error={report.error} onRetry={() => report.refetch()} />
            : <div className="card"><Spinner label="공고를 판정하는 중" /></div>}
        </div>
        <aside className="card p-5">
          <h2 className="text-base font-bold">우리 회사</h2>
          <p className="mb-4 mt-0.5 text-xs text-muted">네 가지만으로 공고마다 자격을 판정합니다.</p>
          <ProfileForm profile={profile} onSubmit={setProfile} busy={report.isFetching} />
          {enabled && !userId && (
            <p className="mt-3 text-xs text-muted">
              <button className="font-semibold text-brand-600 hover:underline" onClick={openAuth}>로그인</button>하면 회사 정보가 저장되고, 자격이 되는 새 공고를 메일로 받습니다.
            </p>
          )}
        </aside>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <WindowPicker />
        {meta.data && (
          <p className="text-xs text-muted">
            공고 {meta.data.noticeCount.toLocaleString('ko-KR')}건 · 출처 {meta.data.sourceCount}곳을 살펴보고 있습니다
          </p>
        )}
      </div>

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="지금 신청 가능" value={`${data.open.count}건`} hint="모든 조건 충족" />
            <Stat label="조건 확인 필요" value={`${data.needsCheck.count}건`} hint="접수 중 포함" />
            {userId && me.data ? (
              <>
                <Stat label="담은 공고" value={`${me.data.activity.trackedCount}건`}
                  hint={me.data.activity.nextDeadlineDays === null ? '다가오는 마감 없음' : `다음 마감 ${formatDday(me.data.activity.nextDeadlineDays)}`} />
                <Stat label="지난 방문 뒤 새 알림" value={`${me.data.activity.newAlerts}건`} hint="자격이 되거나 확인이 필요한 공고" />
              </>
            ) : (
              <>
                <Stat label="조건부로 놓친 공고" value={`${data.missedConditional.count}건`} hint="추가 요건만 미확인" />
                <Stat label="조건 하나 차이" value={`${data.nearMiss.count}건`} hint="하나만 달라서 미충족" />
              </>
            )}
          </div>

          <Panel title="마감 월별 놓친 보조금">
            <div className="px-4 pb-5 pt-8 sm:px-5"><MonthlyChart monthly={data.monthly} /></div>
          </Panel>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="지금 신청할 수 있는 공고" action={moreLink}>
              {data.open.items.length
                ? <ul className="mt-2 divide-y divide-line">{data.open.items.map((item) => <OpenRow key={item.notice.id} item={item} />)}</ul>
                : <p className="px-5 py-8 text-center text-sm text-muted">지금은 모든 조건을 충족하는 접수 중 공고가 없습니다.</p>}
            </Panel>
            <Panel title="다가오는 마감" action={userId ? <Link to="/my" className="text-sm font-medium text-brand-600 hover:underline">내 공고</Link> : undefined}>
              {upcoming.length
                ? <ul className="mt-2 divide-y divide-line">{upcoming.map((entry) => <DeadlineRow key={entry.id} entry={entry} />)}</ul>
                : <p className="px-5 py-8 text-center text-sm text-muted">다가오는 마감이 없습니다.</p>}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
