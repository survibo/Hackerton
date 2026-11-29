// 공고 목록: 접수 중 / 마감으로 먼저 나누고, 그 안에서 판정 결과별로 본다.
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Lock, Search } from 'lucide-react';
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
      { key: 'nearOpen', label: '아깝게 미충족', description: '조건 하나만 어긋난, 지금 접수 중인 자금 지원입니다. 기준 해석에 여지가 있을 수 있으니 신청 전에 주관기관에 문의해 보세요.' },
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
const NEAR_TABS: ReportGroupKey[] = ['nearOpen', 'nearMiss'];
const GAP_NAMES = ['업력', '대표 나이', '업종', '지역'];

/** 조건 하나 차이 목록을 어긋난 조건별로 추린다 (유료 플랜). 무료 플랜에는 무엇을 할 수 있는지만 알린다. */
function GapFilter({ items, paid, name, onName, closeOnly, onCloseOnly }: {
  items: ReportItem[]; paid: boolean; name: string; onName: (name: string) => void; closeOnly: boolean; onCloseOnly: (on: boolean) => void;
}) {
  if (!paid) {
    return (
      <p className="flex items-start gap-2 rounded-2xl bg-brand-50 px-4 py-3 text-sm text-brand-900">
        <Lock className="mt-0.5 size-4 shrink-0" />
        <span>유료 플랜은 무엇이 얼마나 어긋났는지 보여주고, 업력·업종처럼 어긋난 조건별로 골라 볼 수 있습니다. <Link to="/pricing" className="font-semibold underline">요금 보기</Link></span>
      </p>
    );
  }
  const count = (gapName: string) => items.filter((item) => item.gap?.name === gapName).length;
  const closeCount = items.filter((item) => item.gap?.close).length;
  const pill = (selected: boolean) => `shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${selected ? 'bg-brand-600 text-white' : 'bg-white text-muted shadow-card hover:text-ink'}`;
  return (
    <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]" role="group" aria-label="어긋난 조건">
      <span className="shrink-0 pr-1 text-[13px] font-medium text-muted">어긋난 조건</span>
      <button type="button" aria-pressed={name === ''} className={pill(name === '')} onClick={() => onName('')}>전체</button>
      {GAP_NAMES.filter((gapName) => count(gapName) > 0).map((gapName) => (
        <button key={gapName} type="button" aria-pressed={name === gapName} className={pill(name === gapName)} onClick={() => onName(gapName)}>
          {gapName} <span className={`tabular-nums ${name === gapName ? 'text-white/70' : 'text-faint'}`}>{count(gapName)}</span>
        </button>
      ))}
      {closeCount > 0 && (
        <button type="button" aria-pressed={closeOnly} className={`${pill(closeOnly)} ml-2`} onClick={() => onCloseOnly(!closeOnly)}>
          근소한 차이만 <span className={`tabular-nums ${closeOnly ? 'text-white/70' : 'text-faint'}`}>{closeCount}</span>
        </button>
      )}
    </div>
  );
}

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
  const [gapName, setGapName] = useState('');
  const [closeOnly, setCloseOnly] = useState(false);
  const data = report.data;
  const group = data?.[active.key];
  const near = NEAR_TABS.includes(active.key);
  const paid = data?.plan === 'paid';

  const items = useMemo(() => {
    if (!group) return [];
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matched = group.items.filter(({ notice, gap }) => {
      if (supportType && notice.supportType !== supportType) return false;
      if (near && paid && gapName && gap?.name !== gapName) return false;
      if (near && paid && closeOnly && !gap?.close) return false;
      const text = `${notice.title} ${notice.org ?? ''} ${notice.source}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
    const order = SORTS[sort].order;
    return order ? [...matched].sort(order) : matched;
  }, [group, query, supportType, sort, near, paid, gapName, closeOnly]);
  const filtered = Boolean(query.trim() || supportType || (near && paid && (gapName || closeOnly)));
  const summary = group && groupSummary(group);

  const selectTab = (key: ReportGroupKey) => {
    setParams({ tab: key }, { replace: true });
    setShown(PAGE_SIZE);
    setGapName('');
    setCloseOnly(false);
  };
  const resetFilters = () => {
    setQuery('');
    setSupportType('');
    setGapName('');
    setCloseOnly(false);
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
          {near && group.items.length > 0 && (
            <GapFilter items={group.items} paid={paid} name={gapName} closeOnly={closeOnly}
              onName={(name) => { setGapName(name); setShown(PAGE_SIZE); }} onCloseOnly={(on) => { setCloseOnly(on); setShown(PAGE_SIZE); }} />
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
