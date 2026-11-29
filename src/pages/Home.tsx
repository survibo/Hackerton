// 첫 화면: 처음 오면 회사 정보부터 묻고, 그다음부터는 놓친 지원금과 지금 할 일을 보여준다.
import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { DEADLINE_KIND, DEFAULT_PROFILE } from '../../shared/constants.js';
import type { DeadlineEntry, HeadlineBrief, ReportItem, ReportResponse } from '../../shared/types.js';
import { ProfileBar, ProfileFields } from '../components/Conditions.js';
import { MonthlyChart } from '../components/MonthlyChart.js';
import { WindowPicker } from '../components/WindowPicker.js';
import { ErrorState, Spinner } from '../components/ui.js';
import { useAuth } from '../lib/auth.js';
import { formatDate, formatDday, formatKrw, formatSupport, windowLabel } from '../lib/format.js';
import { useMeta } from '../lib/queries.js';
import { useSettings, useSettingsReport } from '../lib/settings.js';

const STEPS = [
  { title: '놓친 금액 확인', body: '자격이 됐는데 이미 마감된 보조금을 금액으로 보여드립니다.' },
  { title: '지금 신청할 공고', body: '접수 중인 공고를 조건별로 판정해 신청할 수 있는 것만 추립니다.' },
  { title: '새 공고 알림', body: '자격이 되는 공고가 새로 뜨면 메일로 먼저 알려드립니다.' },
];

function Onboarding() {
  const { enabled, userId, openAuth } = useAuth();
  const { setProfile } = useSettings();
  const meta = useMeta();
  const [draft, setDraft] = useState(DEFAULT_PROFILE);

  return (
    <div className="mx-auto max-w-xl pt-4 sm:pt-10">
      <p className="text-sm font-semibold text-brand-600">
        {meta.data ? `공고 ${meta.data.noticeCount.toLocaleString('ko-KR')}건 · 출처 ${meta.data.sourceCount}곳을 살펴보는 중` : '창업 지원사업 자격 판정'}
      </p>
      <h1 className="mt-3 text-[28px] font-bold leading-tight tracking-tight sm:text-4xl sm:leading-tight">
        자격이 됐는데 놓친 지원금,<br />얼마인지 확인해 보세요
      </h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted">회사 정보 네 가지만 고르면 바로 계산합니다. 가입은 필요 없습니다.</p>

      <form className="card mt-7 p-5 sm:p-6" onSubmit={(event) => { event.preventDefault(); setProfile(draft); }}>
        <ProfileFields profile={draft} onChange={setDraft} />
        <button className="btn-primary mt-5 h-13 w-full text-base">내 놓친 지원금 보기 <ArrowRight className="size-4.5" /></button>
      </form>
      {enabled && !userId && (
        <p className="mt-4 text-center text-sm text-muted">이미 계정이 있나요? <button className="link" onClick={openAuth}>로그인</button></p>
      )}

      <ol className="mt-10 space-y-5">
        {STEPS.map(({ title, body }, index) => (
          <li key={title} className="flex gap-3.5">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-100 text-sm font-bold text-brand-700">{index + 1}</span>
            <span>
              <span className="block text-[15px] font-semibold">{title}</span>
              <span className="mt-0.5 block text-sm leading-relaxed text-muted">{body}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Brief({ label, brief }: { label: string; brief?: HeadlineBrief }) {
  if (!brief) return null;
  return (
    <a href={brief.url} target="_blank" rel="noreferrer" className="block rounded-2xl bg-white/8 px-4 py-3.5 transition-colors hover:bg-white/12">
      <p className="text-xs font-medium text-white/60">{label} · {brief.daysAgo}일 전 마감</p>
      <p className="mt-1 line-clamp-1 text-sm font-medium text-white">{brief.title}</p>
      <p className="mt-0.5 text-[15px] font-bold tabular-nums text-white">{formatKrw(brief.amountKrw)}</p>
    </a>
  );
}

function Headline({ report }: { report: ReportResponse }) {
  const { headline, windowDays } = report;
  const nothing = headline.maxKrw === 0;
  return (
    <section className="rounded-3xl bg-ink p-6 text-white sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[15px] font-medium text-white/70">자격이 됐는데 놓친 지원금</p>
        <WindowPicker dark />
      </div>
      <p className="mt-4 text-[44px] font-bold leading-none tracking-tight tabular-nums sm:text-6xl">{formatKrw(headline.confirmedKrw)}</p>
      <p className="mt-4 text-[15px] leading-relaxed text-white/70">
        {nothing
          ? `${windowLabel(windowDays)} 동안에는 금액이 확인된 놓친 보조금이 없습니다. 기간을 넓히거나 내 조건을 바꿔 보세요.`
          : <>{windowLabel(windowDays)} 동안 모든 조건을 충족한 보조금 {headline.confirmedCount}건의 합계입니다.
            {headline.maxKrw > headline.confirmedKrw && <> 추가 요건 하나만 맞았다면 <strong className="font-semibold text-white">최대 {formatKrw(headline.maxKrw)}</strong> ({headline.maxCount}건).</>}</>}
      </p>
      {!nothing && (
        <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
          <Brief label="가장 큰 금액" brief={headline.biggest} />
          {headline.latest?.url !== headline.biggest?.url && <Brief label="가장 최근" brief={headline.latest} />}
        </div>
      )}
      <Link to="/notices?tab=missedFunding" className="btn mt-6 bg-white text-ink hover:bg-white/90">
        놓친 공고 보기 <ArrowRight className="size-4" />
      </Link>
    </section>
  );
}

function Stat({ label, value, hint, to, accent = false }: { label: string; value: number; hint: string; to: string; accent?: boolean }) {
  return (
    <Link to={to} className="card group block p-5 transition-colors hover:bg-brand-50/50">
      <p className="flex items-center justify-between text-sm font-medium text-muted">{label} <ChevronRight className="size-4 text-faint transition-transform group-hover:translate-x-0.5" /></p>
      <p className={`mt-2 text-3xl font-bold tabular-nums ${accent && value > 0 ? 'text-brand-600' : ''}`}>{value}<span className="ml-0.5 text-lg font-semibold text-ink">건</span></p>
      <p className="mt-1 text-[13px] text-faint">{hint}</p>
    </Link>
  );
}

function Row({ url, daysLeft, title, meta }: { url: string; daysLeft: number; title: string; meta: string }) {
  return (
    <li>
      <a href={url} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-surface">
        <span className={`w-12 shrink-0 text-sm font-bold tabular-nums ${daysLeft <= 7 ? 'text-red-600' : 'text-brand-600'}`}>{daysLeft === 0 ? '오늘' : formatDday(daysLeft)}</span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-1 text-[15px] font-semibold">{title}</span>
          <span className="mt-0.5 line-clamp-1 text-[13px] text-muted">{meta}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-faint" />
      </a>
    </li>
  );
}

const openMeta = ({ notice }: ReportItem) => [formatSupport(notice.supportType, notice.maxAmountKrw), notice.org ?? notice.source].filter(Boolean).join(' · ');
const trackedMeta = (entry: DeadlineEntry) => [`${formatDate(entry.applyEnd)} 마감`, entry.status, formatSupport(entry.supportType, entry.maxAmountKrw)].filter(Boolean).join(' · ');

function Panel({ title, to, linkLabel, children }: { title: string; to?: string; linkLabel?: string; children: React.ReactNode }) {
  return (
    <section className="card overflow-hidden pb-2">
      <div className="flex items-center justify-between px-5 pb-1 pt-5">
        <h2 className="text-[17px] font-bold">{title}</h2>
        {to && <Link to={to} className="flex items-center text-sm font-semibold text-muted hover:text-ink">{linkLabel} <ChevronRight className="size-4" /></Link>}
      </div>
      {children}
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="공고를 판정하는 중">
      <div className="skeleton h-72 rounded-3xl bg-line" />
      <div className="grid grid-cols-2 gap-3"><div className="skeleton h-32 rounded-3xl bg-line" /><div className="skeleton h-32 rounded-3xl bg-line" /></div>
    </div>
  );
}

const MAX_TRACKED = 5;

function Dashboard() {
  const report = useSettingsReport('summary');
  const meta = useMeta();
  const data = report.data;
  const tracked = data?.deadlines.filter((entry) => entry.kind === DEADLINE_KIND.TRACKED && entry.daysLeft >= 0).slice(0, MAX_TRACKED) ?? [];

  return (
    <div className="space-y-4">
      <ProfileBar />
      {!data ? (
        report.isError ? <ErrorState error={report.error} onRetry={() => report.refetch()} /> : <HomeSkeleton />
      ) : (
        <div className={`space-y-4 transition-opacity ${report.isPlaceholderData ? 'opacity-50' : ''}`}>
          <Headline report={data} />

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
            <Stat to="/notices?tab=open" label="지금 신청 가능" value={data.open.count} hint="모든 조건 충족" accent />
            <Stat to="/notices?tab=needsCheck" label="확인 필요" value={data.needsCheck.count} hint="조건에 답하면 정해져요" />
            <div className="col-span-2 sm:col-span-1">
              <Stat to="/notices?tab=nearOpen" label="아깝게 미충족" value={data.nearOpen.count} hint="조건 하나만 어긋난 접수 중 공고" />
            </div>
          </div>

          {tracked.length > 0 && (
            <Panel title="저장한 공고 마감" to="/my" linkLabel="내 공고">
              <ul>{tracked.map((entry) => <Row key={entry.id} url={entry.url} daysLeft={entry.daysLeft} title={entry.title} meta={trackedMeta(entry)} />)}</ul>
            </Panel>
          )}

          <Panel title="지금 신청할 수 있는 공고" to="/notices?tab=open" linkLabel={`전체 ${data.open.count}건`}>
            {data.open.items.length
              ? <ul>{data.open.items.map((item) => <Row key={item.notice.id} url={item.notice.url} daysLeft={item.daysLeft} title={item.notice.title} meta={openMeta(item)} />)}</ul>
              : <p className="px-5 py-10 text-center text-sm text-muted">지금은 모든 조건을 충족하는 접수 중 공고가 없습니다.</p>}
          </Panel>

          <section className="card p-5">
            <h2 className="text-[17px] font-bold">월별 놓친 보조금</h2>
            <p className="mt-0.5 text-[13px] text-faint">최근 12개월, 마감한 달 기준</p>
            <div className="pt-8"><MonthlyChart monthly={data.monthly} /></div>
          </section>

          <p className="px-1 text-xs text-faint">
            공고 {data.scanned.toLocaleString('ko-KR')}건을 판정했습니다 · 기준일 {formatDate(data.asOf)}
            {meta.data && ` · 출처 ${meta.data.sourceCount}곳`}
          </p>
        </div>
      )}
    </div>
  );
}

export function Home() {
  const { loading } = useAuth();
  const { configured, ready } = useSettings();
  if (loading || !ready) return <Spinner />;
  return configured ? <Dashboard /> : <Onboarding />;
}
