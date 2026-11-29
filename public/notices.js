// 공고별 내역: 탭으로 나눈 공고 목록과 판정 근거. 조건 변경, 검색, 정렬을 이 페이지 안에서 한다.
import { $, count, escapeHtml, formatKrw, windowLabel } from './format.js';
import { profileLine } from './hero.js';
import { mountProfileForm } from './profileForm.js';
import { fetchReport, isPaid, setPaid } from './session.js';

const PAGE_SIZE = 10; // 목록을 한 번에 보여주는 공고 수
const ALL_GAPS = '전체';

const TABS = [
  { key: 'missedFunding', label: '받을 수 있었던 지원금', caption: '모든 조건을 충족했는데 이미 마감된 자금 지원입니다. 신청만 했다면 심사 대상이었습니다.' },
  { key: 'missedConditional', label: '추가 요건 확인 시', caption: '지역·업력·나이·업종은 충족했고, 투자 유치 실적 같은 추가 요건만 직접 확인하면 되는 마감 공고입니다.' },
  { key: 'open', label: '지금 신청 가능', caption: '자격을 충족했고 아직 접수 중입니다. 자금 지원을 먼저, 그 안에서는 마감이 가까운 순서입니다.' },
  { key: 'nearMiss', label: '조건 하나 차이', caption: '조건이 딱 하나 달라서 자격이 안 된 자금 지원입니다. 무엇이 다른지 보여드립니다. 그 조건을 맞출 수 있는지는 공고 원문과 주관기관에 확인하세요.' },
  { key: 'needsCheck', label: '확인 필요', caption: '공고 본문만으로는 일부 조건을 확인하지 못했습니다. 충족으로 세지 않았습니다.' },
  { key: 'missedOther', label: '놓친 교육·행사', caption: '자격을 충족했지만 마감된 교육·공간·행사입니다. 금액 합계에는 넣지 않았습니다.' },
];
const VERDICT_STYLE = {
  충족: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  미충족: 'bg-red-50 text-red-700 ring-1 ring-red-200',
  '확인 필요': 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
};
const TYPE_STYLE = {
  보조금: 'bg-slate-900 text-white',
  투자: 'bg-violet-100 text-violet-700',
  융자: 'bg-sky-100 text-sky-700',
  상금: 'bg-orange-100 text-orange-700',
  비현금: 'bg-slate-100 text-slate-600',
};
const SORTERS = {
  default: null, // 서버가 준 순서
  amount: (a, b) => (b.notice.maxAmountKrw ?? 0) - (a.notice.maxAmountKrw ?? 0),
  deadline: (a, b) => Math.abs(a.daysLeft) - Math.abs(b.daysLeft),
};

const requestedTab = new URLSearchParams(location.search).get('tab');
const state = {
  report: null,
  tab: TABS.some((tab) => tab.key === requestedTab) ? requestedTab : null,
  shown: PAGE_SIZE,
  query: '',
  sort: 'default',
  amountOnly: false,
  gap: ALL_GAPS,
};

// ---------- 목록 한 줄 ----------

const deadlineLabel = (item) =>
  item.daysLeft < 0 ? `${count(-item.daysLeft)}일 전 마감` : item.daysLeft === 0 ? '오늘 마감' : `마감 D-${item.daysLeft}`;

function checkChips(checks) {
  return checks.map((check) =>
    `<span class="inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${VERDICT_STYLE[check.verdict]}" title="${escapeHtml(check.reason)}">${escapeHtml(check.name)} ${escapeHtml(check.verdict)}</span>`).join(' ');
}

function detailBlock(item) {
  const { evidence = {} } = item.notice;
  // 잠긴 공고는 서버가 근거를 내려주지 않는다. 흐리게 보일 자리만 채운다.
  const reasons = item.checks.map((check) => `<li><b class="text-slate-800">${escapeHtml(check.name)}</b> ${escapeHtml(check.reason ?? '판정 근거는 유료 플랜에서 확인할 수 있습니다')}</li>`).join('');
  const quotes = [['신청 대상', evidence.target], ['업종', evidence.industry], ['금액', evidence.amount]]
    .filter(([, quote]) => quote)
    .map(([label, quote]) => `<li><b class="text-slate-800">${label} 근거</b> “${escapeHtml(quote)}”</li>`).join('');
  return `<ul class="mt-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 space-y-1 leading-relaxed">${reasons}${quotes}</ul>`;
}

/** 금액은 "받을 수 있는 돈"이므로 빼기 기호나 경고색을 쓰지 않는다. 놓쳤다는 사실은 마감 표시가 전한다. */
function amountBlock(item) {
  const { notice } = item;
  const type = notice.supportType;
  const typeBadge = `<span class="rounded-md px-1.5 py-0.5 text-[11px] font-bold ${TYPE_STYLE[type] ?? 'bg-slate-100 text-slate-500'}">${escapeHtml(type ?? '유형 미확인')}</span>`;
  const amount = notice.maxAmountKrw
    ? `<p class="mt-1 text-lg font-extrabold tabular text-slate-900">${formatKrw(notice.maxAmountKrw)}</p>
       <p class="text-[11px] text-slate-500">${item.daysLeft < 0 ? '받을 수 있었던 최대 금액' : '받을 수 있는 최대 금액'}</p>`
    : `<p class="mt-1 text-sm font-semibold text-slate-400">${type === '비현금' ? '금액 없음' : '금액 미기재'}</p>`;
  return `<div class="sm:w-40 shrink-0 sm:text-right">${typeBadge}${amount}</div>`;
}

/** 조건 하나 차이인 공고: 무엇이 다른지 한 줄로. */
function gapLine(item) {
  if (!item.gap) return '';
  return `<p class="mt-2 rounded-lg bg-amber-50 text-amber-900 text-xs px-2.5 py-1.5"><b>${escapeHtml(item.gap.name)}만 다릅니다.</b> ${escapeHtml(item.gap.reason ?? '')}</p>`;
}

function noticeRow(item, index) {
  const { notice } = item;
  const locked = Boolean(item.locked);
  const rounds = item.rounds > 1 ? `<span class="ml-1.5 align-middle rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">같은 사업 공고 ${item.rounds}건</span>` : '';
  const deadlineTone = item.daysLeft < 0 ? 'bg-slate-200 text-slate-700' : item.daysLeft <= 7 ? 'bg-[#e5484d] text-white' : 'bg-emerald-100 text-emerald-800';
  return `<li class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 hover:border-slate-300 hover:shadow-sm transition">
    <div class="flex flex-col-reverse sm:flex-row sm:items-start gap-2 sm:gap-5">
      <div class="min-w-0 flex-1">
        <a href="${escapeHtml(notice.url)}" target="_blank" rel="noopener" class="font-bold leading-snug hover:underline">${escapeHtml(notice.title)}</a>${rounds}
        <p class="text-xs text-slate-500 mt-1.5">
          <span class="rounded-md px-1.5 py-0.5 font-bold ${deadlineTone}">${deadlineLabel(item)}</span>
          ${escapeHtml(notice.applyEnd)} · ${escapeHtml(notice.org ?? '')} · 출처 ${escapeHtml(notice.source)}
        </p>
        ${gapLine(item)}
        <div class="mt-2 flex flex-wrap gap-1">${checkChips(item.checks)}</div>
        ${item.daysLeft >= 0 ? `<a href="${escapeHtml(notice.url)}" target="_blank" rel="noopener" class="mt-3 inline-block rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-xs font-bold px-3 py-2">공고 원문에서 신청하기 →</a>` : ''}
      </div>
      ${amountBlock(item)}
    </div>
    <div class="relative">
      ${locked
        ? '<a href="/pricing.html#plans" class="mt-2 inline-block text-xs font-semibold text-slate-500 hover:text-slate-800 hover:underline">🔒 조건별 상세 근거와 공고 원문 인용은 유료 플랜에서 볼 수 있습니다</a>'
        : `<details class="mt-2" ${index === 0 ? 'open' : ''}>
             <summary class="cursor-pointer text-xs font-bold text-slate-700 hover:text-slate-900">판정 근거 보기</summary>${detailBlock(item)}
           </details>`}
    </div>
  </li>`;
}

// ---------- 검색, 정렬, 걸러 보기 ----------

function visibleItems() {
  const query = state.query.trim().toLowerCase();
  const items = state.report[state.tab].items.filter((item) =>
    (!query || `${item.notice.title} ${item.notice.org ?? ''}`.toLowerCase().includes(query))
    && (!state.amountOnly || item.notice.maxAmountKrw)
    && (state.gap === ALL_GAPS || item.gap?.name === state.gap));
  const sorter = SORTERS[state.sort];
  return sorter ? [...items].sort(sorter) : items;
}

/** "조건 하나 차이" 탭에서만: 어떤 조건이 다른 공고인지 골라 본다. */
function gapFilterHtml() {
  if (state.tab !== 'nearMiss') return '';
  const counts = new Map();
  for (const item of state.report.nearMiss.items) counts.set(item.gap.name, (counts.get(item.gap.name) ?? 0) + 1);
  const chip = (name, total) => `<button data-gap="${escapeHtml(name)}" class="rounded-full px-3 py-1.5 font-semibold border ${state.gap === name ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'}">${escapeHtml(name)} ${count(total)}</button>`;
  return chip(ALL_GAPS, state.report.nearMiss.count) + [...counts].map(([name, total]) => chip(name, total)).join('');
}

function tabButton(tab, group) {
  const active = state.tab === tab.key;
  return `<button data-tab="${tab.key}" class="whitespace-nowrap rounded-full px-3.5 py-2 font-semibold border transition ${active ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'}">
    ${tab.label} <span class="tabular ${active ? 'text-slate-300' : 'text-slate-400'}">${count(group.count)}</span></button>`;
}

function render() {
  const { report } = state;
  $('#tabs').innerHTML = TABS.map((tab) => tabButton(tab, report[tab.key])).join('');
  $('#tab-caption').textContent = TABS.find((tab) => tab.key === state.tab).caption;
  $('#gap-filter').innerHTML = gapFilterHtml();

  const items = visibleItems();
  const total = report[state.tab].count;
  $('#result-count').textContent = items.length === total ? `${count(total)}건` : `${count(total)}건 중 ${count(items.length)}건`;
  const more = items.length > state.shown
    ? `<li class="text-center"><button data-more class="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold hover:bg-slate-50">더 보기 (${count(items.length - state.shown)}건 남음)</button></li>`
    : '';
  $('#notice-list').innerHTML = items.length
    ? items.slice(0, state.shown).map(noticeRow).join('') + more
    : '<li class="bg-white rounded-2xl border border-slate-200 px-5 py-10 text-center text-sm text-slate-500">해당하는 공고가 없습니다. 검색어나 조건을 바꿔 보세요.</li>';
}

/** 목록을 바꾸는 조작은 모두 여기로: 상태를 고치고 처음 쪽부터 다시 그린다. */
function update(changes) {
  Object.assign(state, changes, { shown: PAGE_SIZE });
  render();
}

/** 처음 보여줄 탭: 확정 놓침이 없으면 조건부 놓침부터. */
const firstTab = (report) => (report.missedFunding.count || !report.missedConditional.count ? 'missedFunding' : 'missedConditional');

async function load() {
  try {
    const { report, profile } = await fetchReport();
    state.report = report;
    state.tab ??= firstTab(report);
    $('#profile-summary').innerHTML = `${profileLine(profile)}<br>${windowLabel(report.windowDays)} · 공고 ${count(report.scanned)}건 판정`;
    render();
  } catch (error) {
    $('#notice-list').innerHTML = `<li class="bg-white rounded-2xl border border-red-200 px-5 py-8 text-center text-sm text-red-600">${escapeHtml(error.message)}</li>`;
  }
}

// ---------- 조작 연결 ----------

$('#tabs').addEventListener('click', (event) => {
  const tab = event.target.closest('[data-tab]')?.dataset.tab;
  if (!tab) return;
  history.replaceState(null, '', `?tab=${tab}`);
  update({ tab, gap: ALL_GAPS });
});
$('#gap-filter').addEventListener('click', (event) => {
  const gap = event.target.closest('[data-gap]')?.dataset.gap;
  if (gap) update({ gap });
});
$('#search').addEventListener('input', (event) => update({ query: event.target.value }));
$('#sort').addEventListener('change', (event) => update({ sort: event.target.value }));
$('#amount-only').addEventListener('change', (event) => update({ amountOnly: event.target.checked }));
$('#notice-list').addEventListener('click', (event) => {
  if (!event.target.closest('[data-more]')) return;
  state.shown += PAGE_SIZE;
  render();
});

// 유료 미리보기를 켜고 끄면 서버에서 그 플랜의 리포트를 다시 받는다 (무료 응답에는 근거가 들어 있지 않다).
$('#paid-toggle').checked = isPaid();
$('#paid-toggle').addEventListener('change', (event) => {
  setPaid(event.target.checked);
  load();
});

// 좁은 화면에서는 조건 패널을 접어 두어 목록이 먼저 보이게 한다.
if (matchMedia('(max-width: 1023px)').matches) $('#profile-panel').open = false;
await mountProfileForm($('#profile-form'), { submitLabel: '이 조건으로 다시 보기', onSubmit: load });
load();
