// 공고별 내역: 판정 결과를 여섯 묶음으로 나눠 보여준다.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { ReportGroup, ReportGroupKey } from '../../shared/types.js';
import { NoticeCard } from '../components/NoticeCard.js';
import { WindowPicker } from '../components/WindowPicker.js';
import { EmptyState, ErrorState, PageHeader, Spinner } from '../components/ui.js';
import { formatKrw } from '../lib/format.js';
import { useReport } from '../lib/queries.js';
import { useSettings } from '../lib/settings.js';

const GROUPS: { key: ReportGroupKey; label: string; description: string }[] = [
  { key: 'open', label: '신청 가능', description: '모든 조건을 충족하고 지금 접수 중인 공고입니다.' },
  { key: 'needsCheck', label: '확인 필요', description: '공고에서 확인하지 못한 조건이나, 직접 확인해야 하는 추가 조건이 남은 공고입니다.' },
  { key: 'missedFunding', label: '놓친 지원금', description: '모든 조건을 충족했지만 이미 마감된, 돈이 지급되는 지원입니다.' },
  { key: 'missedConditional', label: '조건부로 놓침', description: '지역·업력·나이·업종은 충족했고 추가 조건만 확인되지 않은 마감 공고입니다.' },
  { key: 'missedOther', label: '놓친 기회', description: '자격은 됐지만 마감된 교육·공간·행사 등 비현금 지원입니다.' },
  { key: 'nearMiss', label: '조건 하나 차이', description: '조건 하나만 달라서 대상이 아니었던 공고입니다. 무엇이 달랐는지 보여드립니다.' },
];
const PAGE_SIZE = 20;

function GroupSummary({ group }: { group: ReportGroup }) {
  const parts = [
    group.grant.totalMaxAmountKrw > 0 && `보조금 ${group.grant.amountKnownCount}건 합계 ${formatKrw(group.grant.totalMaxAmountKrw)}`,
    ...group.otherCash.filter((totals) => totals.totalMaxAmountKrw > 0).map((totals) => `${totals.type} ${formatKrw(totals.totalMaxAmountKrw)}`),
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return <p className="text-sm font-semibold tabular-nums text-ink">{parts.join(' · ')}</p>;
}

export function Notices() {
  const { profile, windowDays } = useSettings();
  const report = useReport(profile, windowDays, 'full');
  const [params, setParams] = useSearchParams();
  const active = GROUPS.find((group) => group.key === params.get('tab')) ?? GROUPS[0];
  const [shown, setShown] = useState(PAGE_SIZE);
  const data = report.data;

  const selectTab = (key: ReportGroupKey) => {
    setParams({ tab: key }, { replace: true });
    setShown(PAGE_SIZE);
  };

  return (
    <div>
      <PageHeader title="공고" description={`${profile.region} · ${profile.industry} 기준으로 판정했습니다.`}>
        <WindowPicker />
      </PageHeader>

      <div className="-mx-4 mb-5 flex gap-1.5 overflow-x-auto px-4 pb-1" role="tablist">
        {GROUPS.map(({ key, label }) => (
          <button key={key} role="tab" aria-selected={active.key === key} onClick={() => selectTab(key)}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium ${active.key === key ? 'border-brand-600 bg-brand-600 text-white' : 'border-line bg-white text-muted hover:text-ink'}`}>
            {label}
            {data && <span className={`tabular-nums ${active.key === key ? 'text-brand-100' : 'text-slate-400'}`}>{data[key].count}</span>}
          </button>
        ))}
      </div>

      {!data ? (
        report.isError ? <ErrorState error={report.error} onRetry={() => report.refetch()} /> : <Spinner label="공고를 판정하는 중" />
      ) : (
        <div className={`space-y-3 transition-opacity ${report.isPlaceholderData ? 'opacity-60' : ''}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="text-sm text-muted">{active.description}</p>
            <GroupSummary group={data[active.key]} />
          </div>

          {data[active.key].items.length === 0 ? (
            <EmptyState title="해당하는 공고가 없습니다">조회 기간을 넓히거나 <Link to="/" className="text-brand-600 underline">회사 정보</Link>를 바꿔 보세요.</EmptyState>
          ) : (
            <>
              {data[active.key].items.slice(0, shown).map((item) => (
                <NoticeCard key={item.notice.id} item={item} trackStatus={data.tracking[item.notice.id] ?? null} />
              ))}
              {data[active.key].items.length > shown && (
                <button className="btn-ghost w-full" onClick={() => setShown(shown + PAGE_SIZE)}>
                  더 보기 ({data[active.key].items.length - shown}건 남음)
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
