// 공고별 내역: 판정 결과를 접수 중 / 마감 / 참고로 묶어 보여준다. 조건은 이 화면에서 바로 바꾼다.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Search } from 'lucide-react';
import { SUPPORT_TYPES } from '../../shared/constants.js';
import type { ReportGroup, ReportGroupKey, ReportItem } from '../../shared/types.js';
import { Conditions } from '../components/Conditions.js';
import { NoticeCard } from '../components/NoticeCard.js';
import { WindowPicker } from '../components/WindowPicker.js';
import { EmptyState, ErrorState, PageHeader, Spinner } from '../components/ui.js';
import { formatKrw } from '../lib/format.js';
import { useSettingsReport } from '../lib/settings.js';

interface Tab { key: ReportGroupKey; label: string; description: string }
const SECTIONS: { title: string; tabs: Tab[] }[] = [
  {
    title: '접수 중',
    tabs: [
      { key: 'open', label: '신청 가능', description: '모든 조건을 충족하고 지금 접수 중인 공고입니다.' },
      { key: 'needsCheck', label: '확인 필요', description: '지금 접수 중이지만 확인하지 못한 조건이 남은 공고입니다. 카드를 펼쳐 조건에 답하면 신청 가능 여부가 정해집니다.' },
    ],
  },
  {
    title: '마감',
    tabs: [
      { key: 'missedFunding', label: '놓친 지원금', description: '모든 조건을 충족했지만 이미 마감된, 돈이 지급되는 지원입니다.' },
      { key: 'missedConditional', label: '조건부로 놓침', description: '마감된 자금 지원 중 확인하지 못한 조건이 남은 공고입니다. 추가 조건만 남은 공고가 먼저 나오고, 위의 "추가 조건 답하기"에 답하면 놓친 지원금인지 아닌지 정리됩니다.' },
      { key: 'missedOther', label: '놓친 기회', description: '마감된 교육·공간·행사 등 비현금 지원입니다. 자격이 확인된 공고가 먼저 나옵니다.' },
    ],
  },
  {
    title: '참고',
    tabs: [
      { key: 'nearMiss', label: '조건 하나 차이', description: '조건 하나만 달라서 대상이 아닌 자금 지원입니다. 무엇이 달랐는지 보여드립니다.' },
    ],
  },
];
const TABS = SECTIONS.flatMap((section) => section.tabs);
const PAGE_SIZE = 20;

const SORTS = {
  default: { label: '기본 순서', order: null },
  deadline: { label: '마감일 가까운 순', order: (a: ReportItem, b: ReportItem) => Math.abs(a.daysLeft) - Math.abs(b.daysLeft) },
  amount: { label: '금액 큰 순', order: (a: ReportItem, b: ReportItem) => (b.notice.maxAmountKrw ?? 0) - (a.notice.maxAmountKrw ?? 0) },
} as const;
type SortKey = keyof typeof SORTS;

function GroupSummary({ group }: { group: ReportGroup }) {
  const parts = [
    group.grant.totalMaxAmountKrw > 0 && `보조금 ${group.grant.amountKnownCount}건 합계 ${formatKrw(group.grant.totalMaxAmountKrw)}`,
    ...group.otherCash.filter((totals) => totals.totalMaxAmountKrw > 0).map((totals) => `${totals.type} ${formatKrw(totals.totalMaxAmountKrw)}`),
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return <p className="text-sm font-semibold tabular-nums text-ink">{parts.join(' · ')}</p>;
}

export function Notices() {
  const report = useSettingsReport('full');
  const [params, setParams] = useSearchParams();
  const active = TABS.find((tab) => tab.key === params.get('tab')) ?? TABS[0];
  const [query, setQuery] = useState('');
  const [supportType, setSupportType] = useState('');
  const [sort, setSort] = useState<SortKey>('default');
  const [shown, setShown] = useState(PAGE_SIZE);
  const data = report.data;
  const all = data?.[active.key].items;

  const items = useMemo(() => {
    if (!all) return [];
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matched = all.filter(({ notice }) => {
      if (supportType && notice.supportType !== supportType) return false;
      const text = `${notice.title} ${notice.org ?? ''} ${notice.source}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
    const order = SORTS[sort].order;
    return order ? [...matched].sort(order) : matched;
  }, [all, query, supportType, sort]);
  const filtered = Boolean(query.trim() || supportType);

  const selectTab = (key: ReportGroupKey) => {
    setParams({ tab: key }, { replace: true });
    setShown(PAGE_SIZE);
  };
  const resetFilters = () => {
    setQuery('');
    setSupportType('');
    setShown(PAGE_SIZE);
  };

  return (
    <div className="space-y-5">
      <PageHeader title="공고" description="내 조건으로 판정한 결과입니다." />

      <Conditions wide><WindowPicker /></Conditions>

      <div className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-1" role="tablist">
        {SECTIONS.map((section) => (
          <div key={section.title} className="shrink-0">
            <p className="mb-1.5 text-xs font-semibold text-muted">{section.title}</p>
            <div className="flex gap-1.5">
              {section.tabs.map(({ key, label }) => (
                <button key={key} role="tab" aria-selected={active.key === key} onClick={() => selectTab(key)}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium ${active.key === key ? 'border-brand-600 bg-brand-600 text-white' : 'border-line bg-white text-muted hover:text-ink'}`}>
                  {label}
                  {data && <span className={`tabular-nums ${active.key === key ? 'text-brand-100' : 'text-slate-400'}`}>{data[key].count}</span>}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {!data ? (
        report.isError ? <ErrorState error={report.error} onRetry={() => report.refetch()} /> : <Spinner label="공고를 판정하는 중" />
      ) : (
        <div className={`space-y-3 transition-opacity ${report.isPlaceholderData ? 'opacity-60' : ''}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="max-w-2xl text-sm text-muted">{active.description}</p>
            <GroupSummary group={data[active.key]} />
          </div>

          <div className="flex flex-wrap gap-2">
            <label className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input className="field pl-9" type="search" placeholder="공고명·기관으로 찾기" aria-label="공고 검색" value={query}
                onChange={(event) => { setQuery(event.target.value); setShown(PAGE_SIZE); }} />
            </label>
            <select className="field w-auto" aria-label="지원 유형" value={supportType} onChange={(event) => { setSupportType(event.target.value); setShown(PAGE_SIZE); }}>
              <option value="">모든 유형</option>
              {SUPPORT_TYPES.map((type) => <option key={type}>{type}</option>)}
            </select>
            <select className="field w-auto" aria-label="정렬" value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
              {Object.entries(SORTS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
          {filtered && (
            <p className="text-xs text-muted">
              {data[active.key].items.length}건 중 {items.length}건 · <button className="font-semibold text-brand-600 hover:underline" onClick={resetFilters}>검색 조건 지우기</button>
            </p>
          )}

          {items.length === 0 ? (
            filtered
              ? <EmptyState title="찾는 공고가 없습니다"><button className="text-brand-600 underline" onClick={resetFilters}>검색 조건 지우기</button></EmptyState>
              : <EmptyState title="해당하는 공고가 없습니다">조회 기간을 넓히거나 위의 내 조건을 바꿔 보세요.</EmptyState>
          ) : (
            <>
              {items.slice(0, shown).map((item) => (
                <NoticeCard key={item.notice.id} item={item} trackStatus={data.tracking[item.notice.id] ?? null} />
              ))}
              {items.length > shown && (
                <button className="btn-ghost w-full" onClick={() => setShown(shown + PAGE_SIZE)}>
                  더 보기 ({items.length - shown}건 남음)
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
