// 공고 목록: 접수 중 / 마감으로 먼저 나누고, 그 안에서 판정 결과별로 본다.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Search } from 'lucide-react';
import { SUPPORT_TYPES } from '../../shared/constants.js';
import type { ReportGroup, ReportGroupKey, ReportItem } from '../../shared/types.js';
import { ProfileBar } from '../components/Conditions.js';
import { NoticeCard } from '../components/NoticeCard.js';
import { WindowPicker } from '../components/WindowPicker.js';
import { CardSkeletons, Chips, EmptyState, ErrorState, Segmented } from '../components/ui.js';
import { formatKrw } from '../lib/format.js';
import { useSettingsReport } from '../lib/settings.js';

interface Tab { key: ReportGroupKey; label: string; description: string }
const SECTIONS = [
  {
    key: 'open',
    title: '접수 중',
    tabs: [
      { key: 'open', label: '신청 가능', description: '모든 조건을 충족하고 지금 접수 중인 공고입니다.' },
      { key: 'needsCheck', label: '확인 필요', description: '확인하지 못한 조건이 남았습니다. 카드에서 조건에 답하면 신청 가능 여부가 정해집니다.' },
    ],
  },
  {
    key: 'closed',
    title: '마감',
    tabs: [
      { key: 'missedFunding', label: '놓친 지원금', description: '모든 조건을 충족했지만 이미 마감된, 돈이 지급되는 지원입니다.' },
      { key: 'missedConditional', label: '조건부', description: '마감된 자금 지원 중 확인하지 못한 조건이 남은 공고입니다. 내 조건의 추가 조건에 답하면 정리됩니다.' },
      { key: 'missedOther', label: '비현금', description: '마감된 교육·공간·행사 등 비현금 지원입니다.' },
      { key: 'nearMiss', label: '조건 하나 차이', description: '조건 하나만 달라서 대상이 아니었던 자금 지원입니다. 무엇이 달랐는지 보여드립니다.' },
    ],
  },
] as const satisfies readonly { key: string; title: string; tabs: readonly Tab[] }[];
type SectionKey = (typeof SECTIONS)[number]['key'];
const PAGE_SIZE = 20;

const SORTS = {
  default: { label: '추천순', order: null },
  deadline: { label: '마감일순', order: (a: ReportItem, b: ReportItem) => Math.abs(a.daysLeft) - Math.abs(b.daysLeft) },
  amount: { label: '금액순', order: (a: ReportItem, b: ReportItem) => (b.notice.maxAmountKrw ?? 0) - (a.notice.maxAmountKrw ?? 0) },
} as const;
type SortKey = keyof typeof SORTS;

function groupSummary(group: ReportGroup): string | null {
  const parts = [
    group.grant.totalMaxAmountKrw > 0 && `보조금 ${group.grant.amountKnownCount}건 합계 ${formatKrw(group.grant.totalMaxAmountKrw)}`,
    ...group.otherCash.filter((totals) => totals.totalMaxAmountKrw > 0).map((totals) => `${totals.type} ${formatKrw(totals.totalMaxAmountKrw)}`),
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

export function Notices() {
  const report = useSettingsReport('full');
  const [params, setParams] = useSearchParams();
  const tabKey = params.get('tab');
  const section = SECTIONS.find(({ tabs }) => tabs.some((tab) => tab.key === tabKey)) ?? SECTIONS[0];
  const active: Tab = section.tabs.find((tab) => tab.key === tabKey) ?? section.tabs[0];
  const [query, setQuery] = useState('');
  const [supportType, setSupportType] = useState('');
  const [sort, setSort] = useState<SortKey>('default');
  const [shown, setShown] = useState(PAGE_SIZE);
  const data = report.data;
  const group = data?.[active.key];

  const items = useMemo(() => {
    if (!group) return [];
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matched = group.items.filter(({ notice }) => {
      if (supportType && notice.supportType !== supportType) return false;
      const text = `${notice.title} ${notice.org ?? ''} ${notice.source}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
    const order = SORTS[sort].order;
    return order ? [...matched].sort(order) : matched;
  }, [group, query, supportType, sort]);
  const filtered = Boolean(query.trim() || supportType);
  const summary = group && groupSummary(group);

  const selectTab = (key: ReportGroupKey) => {
    setParams({ tab: key }, { replace: true });
    setShown(PAGE_SIZE);
  };
  const resetFilters = () => {
    setQuery('');
    setSupportType('');
    setShown(PAGE_SIZE);
  };
  const sectionCount = (tabs: readonly Tab[]) => (data ? tabs.reduce((sum, tab) => sum + data[tab.key].count, 0) : undefined);

  return (
    <div className="space-y-4">
      <ProfileBar />

      <Segmented label="접수 상태" full value={section.key as SectionKey}
        options={SECTIONS.map(({ key, title, tabs }) => ({ value: key as SectionKey, label: title, count: sectionCount(tabs) }))}
        onChange={(key) => selectTab(SECTIONS.find((candidate) => candidate.key === key)!.tabs[0].key)} />

      <Chips label="판정 결과" value={active.key} onChange={selectTab}
        options={section.tabs.map(({ key, label }) => ({ value: key, label, count: data?.[key].count }))} />

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-1">
        <div className="min-w-0 flex-1 basis-72">
          <p className="text-sm leading-relaxed text-muted">{active.description}</p>
          {summary && <p className="mt-1 text-sm font-bold tabular-nums text-ink">{summary}</p>}
        </div>
        {section.key === 'closed' && <WindowPicker />}
      </div>

      {!group ? (
        report.isError ? <ErrorState error={report.error} onRetry={() => report.refetch()} /> : <CardSkeletons />
      ) : (
        <div className={`space-y-3 transition-opacity ${report.isPlaceholderData ? 'opacity-50' : ''}`}>
          {group.items.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <label className="relative flex-1 basis-full sm:basis-0">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
                <input className="field bg-white pl-10 shadow-card" type="search" placeholder="공고명·기관으로 찾기" aria-label="공고 검색" value={query}
                  onChange={(event) => { setQuery(event.target.value); setShown(PAGE_SIZE); }} />
              </label>
              <select className="field w-auto flex-1 bg-white shadow-card sm:flex-none" aria-label="지원 유형" value={supportType} onChange={(event) => { setSupportType(event.target.value); setShown(PAGE_SIZE); }}>
                <option value="">모든 유형</option>
                {SUPPORT_TYPES.map((type) => <option key={type}>{type}</option>)}
              </select>
              <select className="field w-auto flex-1 bg-white shadow-card sm:flex-none" aria-label="정렬" value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
                {Object.entries(SORTS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </div>
          )}
          {filtered && items.length > 0 && (
            <p className="px-1 text-[13px] text-muted">
              {group.items.length}건 중 {items.length}건 · <button className="link" onClick={resetFilters}>필터 지우기</button>
            </p>
          )}

          {items.length === 0 ? (
            filtered
              ? <EmptyState title="찾는 공고가 없습니다"><button className="link" onClick={resetFilters}>필터 지우기</button></EmptyState>
              : <EmptyState title="해당하는 공고가 없습니다">{section.key === 'closed' ? '조회 기간을 넓히거나 내 조건을 바꿔 보세요.' : '내 조건을 바꾸면 결과가 달라질 수 있습니다.'}</EmptyState>
          ) : (
            <>
              {items.slice(0, shown).map((item) => (
                <NoticeCard key={item.notice.id} item={item} trackStatus={data.tracking[item.notice.id] ?? null} />
              ))}
              {items.length > shown && (
                <button className="btn w-full bg-white text-body shadow-card hover:bg-fill" onClick={() => setShown(shown + PAGE_SIZE)}>
                  더 보기 <span className="font-medium text-faint">{items.length - shown}건 남음</span>
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
