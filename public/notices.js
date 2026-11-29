// 공고별 내역: 탭으로 나눈 공고 목록과 판정 근거. 조건 변경, 검색, 정렬을 이 페이지 안에서 한다.
import { $, count, escapeHtml, formatKrw, windowLabel, smooth } from './format.js';
import { mountProfileForm } from './profileForm.js';
import { mountFactsPanel } from './factsPanel.js';
import { answerRequirement, fetchMeta, fetchReport, isPaid, isSignedIn, onAuthChange, openLogin, setPaid, setTracked } from './session.js';
import { toast } from './toast.js';

const PAGE_SIZE = 10; // 목록을 한 번에 보여주는 공고 수
const ALL_GAPS = '전체';

const TRACKED_TAB = 'tracked'; // 담아 둔 공고. 로그인한 계정에만 있다
const EXTRA_CHECK = '추가 조건';
const MY_ANSWER = '내 확인';
const TABS = [
  { key: TRACKED_TAB, label: '내 공고' },
  { key: 'open', label: '지금 신청 가능' },
  { key: 'nearMiss', label: '조건 하나 차이' },
  { key: 'needsCheck', label: '확인 필요' },
  { key: 'missedFunding', label: '받을 수 있었던 지원금' },
  { key: 'missedConditional', label: '추가 요건 확인 시' },
  { key: 'missedOther', label: '놓친 교육·행사' },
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
const isClosed = (item) => item.daysLeft < 0;
const SORTERS = {
  default: (a, b) => isClosed(a) - isClosed(b), // 서버가 준 순서를 지키되, 마감된 공고는 접수 중인 공고 뒤로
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
  isClosed(item) ? `마감 · ${count(-item.daysLeft)}일 전` : item.daysLeft === 0 ? '오늘 마감' : `마감 D-${item.daysLeft}`;

function checkChips(checks) {
  // 충족한 조건을 줄줄이 늘어놓지 않는다. 걸리는 조건만 보여주고, 없으면 한마디로 끝낸다.
  // 추가 조건은 바로 아래 상자에서 하나씩 확인하므로 칩으로 또 말하지 않는다.
  const open = checks.filter((check) => check.verdict !== '충족' && !check.requirements?.length);
  if (!open.length && checks.some((check) => check.verdict !== '충족')) return '';
  if (!open.length) return `<span class="inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${VERDICT_STYLE.충족}">조건 충족</span>`;
  return open.map((check) =>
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
       <p class="text-[11px] text-slate-500">최대</p>`
    : `<p class="mt-1 text-sm font-semibold text-slate-400">${type === '비현금' ? '금액 없음' : '금액 미기재'}</p>`;
  return `<div class="sm:w-40 shrink-0 sm:text-right">${typeBadge}${amount}</div>`;
}

/** 조건 하나 차이인 공고: 무엇이 다른지 한 줄로. */
function gapLine(item) {
  if (!item.gap?.reason) return ''; // 사유가 가려진 공고는 아래 칩이 같은 내용을 전한다
  return `<p class="mt-2 rounded-lg bg-amber-50 text-amber-900 text-xs px-2.5 py-1.5"><b>${escapeHtml(item.gap.name)}</b> ${escapeHtml(item.gap.reason ?? '')}</p>`;
}

function noticeRow(item, index) {
  const { notice } = item;
  const locked = Boolean(item.locked);
  const rounds = item.rounds > 1 ? `<span class="ml-1.5 align-middle rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">같은 사업 공고 ${item.rounds}건</span>` : '';
  const deadlineTone = isClosed(item) ? 'bg-slate-300 text-slate-600' : item.daysLeft <= 7 ? 'bg-[#e5484d] text-white' : 'bg-emerald-100 text-emerald-800';
  return `<li class="${isClosed(item) ? 'closed' : 'bg-white'} rounded-2xl border border-slate-200 p-4 sm:p-5 hover:border-slate-300 hover:shadow-sm transition">
    <div class="flex flex-col-reverse sm:flex-row sm:items-start gap-2 sm:gap-5">
      <div class="min-w-0 flex-1">
        <a href="${escapeHtml(notice.url)}" target="_blank" rel="noopener" class="font-bold leading-snug hover:underline">${escapeHtml(notice.title)}</a>${rounds}
        <p class="text-xs text-slate-500 mt-1.5">
          <span class="rounded-md px-1.5 py-0.5 font-bold ${deadlineTone}">${deadlineLabel(item)}</span>
          ${escapeHtml(notice.org ?? notice.source)}
        </p>
        ${gapLine(item)}
        <div class="mt-2 flex flex-wrap gap-1 empty:hidden">${checkChips(item.checks)}</div>
        ${requirementRows(item)}
        <div class="mt-3 flex flex-wrap items-center gap-2">
          ${!isClosed(item) ? `<a href="${escapeHtml(notice.url)}" target="_blank" rel="noopener" class="rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-xs font-bold px-3 py-2">신청하기 →</a>` : ''}
          ${trackControl(item)}
        </div>
      </div>
      ${amountBlock(item)}
    </div>
    <div class="relative">
      ${locked
        ? '<a href="/pricing.html#plans" class="mt-2 inline-block text-xs font-semibold text-slate-500 hover:text-slate-800 hover:underline">🔒 판정 근거 (유료)</a>'
        : `<details class="mt-2">
             <summary class="cursor-pointer text-xs font-bold text-slate-700 hover:text-slate-900">판정 근거</summary>${detailBlock(item)}
           </details>`}
    </div>
  </li>`;
}

// ---------- 계정에 쌓이는 조작: 담기, 추가 조건 확인 ----------

let trackStatuses = [];

/** 담기 전에는 버튼, 담은 뒤에는 진행 상태 고르기. */
function trackControl(item) {
  const id = escapeHtml(item.notice.id);
  const status = state.report.tracking?.[item.notice.id];
  if (!status) {
    return `<button data-track="${id}" data-status="${escapeHtml(trackStatuses[0])}" class="rounded-lg border border-slate-300 bg-white hover:border-slate-500 text-slate-700 text-xs font-bold px-3 py-2">☆ 담기</button>`;
  }
  const option = (value, label) => `<option value="${escapeHtml(value)}" ${value === status ? 'selected' : ''}>${escapeHtml(label)}</option>`;
  return `<select data-track="${id}" aria-label="진행 상태" class="rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold px-2 py-2">
    ${trackStatuses.map((value) => option(value, `★ ${value}`)).join('')}${option('', '담기 취소')}</select>`;
}

/** 추가 조건마다 "해당 / 해당 없음"을 눌러 확인한다. 회사 정보로 이미 판정된 조건은 그 결과가 눌린 채로 보인다. */
function requirementRows(item) {
  const requirements = item.checks.find((check) => check.name === EXTRA_CHECK)?.requirements;
  if (!requirements?.length) return '';
  const button = (requirement, met, label) => {
    const tone = requirement.met !== met ? 'bg-white text-slate-600 border-slate-300 hover:border-slate-500'
      : met ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-700 text-white border-slate-700';
    return `<button data-answer="${met}" aria-pressed="${requirement.met === met}" class="rounded-md border px-2.5 py-1 font-semibold whitespace-nowrap ${tone}">${label}</button>`;
  };
  return `<div class="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2">
    <p class="text-[11px] font-bold text-amber-800">직접 확인할 조건</p>
    <ul class="mt-1 divide-y divide-amber-100 text-xs">${requirements.map((requirement) => `
    <li class="flex items-center gap-1.5 py-1.5" data-notice="${escapeHtml(item.notice.id)}" data-requirement="${escapeHtml(requirement.text)}" data-met="${requirement.met}" data-by="${escapeHtml(requirement.by ?? '')}">
      <span class="min-w-0 flex-1 text-slate-800">${escapeHtml(requirement.text)}${requirement.by ? ` <span class="text-slate-400">· ${escapeHtml(requirement.by)}</span>` : ''}</span>
      <span class="shrink-0 flex gap-1">${button(requirement, true, '해당')}${button(requirement, false, '해당 없음')}</span>
    </li>`).join('')}</ul></div>`;
}

/** 계정 정보를 고치고 목록을 다시 판정받는다. 비회원이면 로그인 창을 연다. */
async function change(action) {
  if (!isSignedIn()) return openLogin();
  try {
    await action();
    await load();
  } catch (error) {
    toast(error.message);
  }
}

// ---------- 검색, 정렬, 걸러 보기 ----------

function visibleItems() {
  const query = state.query.trim().toLowerCase();
  const items = state.report[state.tab].items.filter((item) =>
    (!query || `${item.notice.title} ${item.notice.org ?? ''}`.toLowerCase().includes(query))
    && (!state.amountOnly || item.notice.maxAmountKrw)
    && (state.gap === ALL_GAPS || item.gap?.name === state.gap));
  return [...items].sort(SORTERS[state.sort]);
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
  $('#gap-filter').innerHTML = gapFilterHtml();

  if (state.tab === TRACKED_TAB && !isSignedIn()) {
    $('#result-count').textContent = '';
    $('#notice-list').innerHTML = `<li class="bg-white rounded-2xl border border-slate-200 px-5 py-10 text-center text-sm text-slate-600">
      <p class="font-bold text-slate-900">담아 둔 공고는 마감 7일 전과 하루 전에 다시 알려드립니다.</p>
      <button data-login class="mt-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white font-bold px-4 py-2">로그인</button></li>`;
    return;
  }

  const items = visibleItems();
  const total = report[state.tab].count;
  $('#result-count').textContent = items.length === total ? `${count(total)}건` : `${count(total)}건 중 ${count(items.length)}건`;
  const more = items.length > state.shown
    ? `<li class="text-center"><button data-more class="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold hover:bg-slate-50">더 보기 (${count(items.length - state.shown)}건 남음)</button></li>`
    : '';
  $('#notice-list').innerHTML = items.length
    ? items.slice(0, state.shown).map(noticeRow).join('') + more
    : '<li class="bg-white rounded-2xl border border-slate-200 px-5 py-10 text-center text-sm text-slate-500">해당하는 공고가 없습니다.</li>';
}

/** 목록을 바꾸는 조작은 모두 여기로: 상태를 고치고 처음 쪽부터 다시 그린다. */
function update(changes) {
  Object.assign(state, changes, { shown: PAGE_SIZE });
  render();
}

/** 처음 보여줄 탭: 지금 신청할 수 있는 공고부터, 비어 있으면 다음 탭. */
const firstTab = (report) => TABS.find((tab) => tab.key !== TRACKED_TAB && report[tab.key].count)?.key ?? 'open';

// 비회원으로 보낸 요청이 로그인 뒤의 요청보다 늦게 도착해도 화면을 덮어쓰지 않도록, 마지막 요청만 반영한다.
let latestLoad = 0;
async function load() {
  const thisLoad = ++latestLoad;
  try {
    const [{ report }, meta] = await Promise.all([fetchReport(), fetchMeta()]);
    if (thisLoad !== latestLoad) return;
    trackStatuses = meta.trackStatuses;
    state.report = report;
    state.tab ??= firstTab(report);
    $('#profile-summary').textContent = `${windowLabel(report.windowDays)} · 공고 ${count(report.scanned)}건`;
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
  smooth(() => update({ tab, gap: ALL_GAPS }));
});
$('#gap-filter').addEventListener('click', (event) => {
  const gap = event.target.closest('[data-gap]')?.dataset.gap;
  if (gap) smooth(() => update({ gap }));
});
$('#search').addEventListener('input', (event) => update({ query: event.target.value }));
$('#sort').addEventListener('change', (event) => smooth(() => update({ sort: event.target.value })));
$('#amount-only').addEventListener('change', (event) => update({ amountOnly: event.target.checked }));
$('#notice-list').addEventListener('click', (event) => {
  if (event.target.closest('[data-login]')) return openLogin();
  if (event.target.closest('[data-more]')) {
    state.shown += PAGE_SIZE;
    return render();
  }

  const trackButton = event.target.closest('button[data-track]');
  if (trackButton) return change(() => setTracked(trackButton.dataset.track, trackButton.dataset.status));

  const answerButton = event.target.closest('[data-answer]');
  if (!answerButton) return;
  const { notice, requirement, met, by } = answerButton.closest('[data-requirement]').dataset;
  const wanted = answerButton.dataset.answer === 'true';
  const isUndo = by === MY_ANSWER && met === String(wanted); // 내가 누른 답을 다시 누르면 확인을 지운다
  change(async () => {
    await answerRequirement(notice, requirement, isUndo ? null : wanted);
    // 해당 없음으로 표시한 공고는 목록에서 빠지므로, 잘못 눌렀을 때 되돌릴 길을 남긴다.
    if (!isUndo && !wanted) toast('해당 없음으로 표시했습니다.', { label: '되돌리기', run: () => change(() => answerRequirement(notice, requirement, null)) });
  });
});
$('#notice-list').addEventListener('change', (event) => {
  const select = event.target.closest('select[data-track]');
  if (select) change(() => setTracked(select.dataset.track, select.value || null));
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
await mountFactsPanel($('#facts-form'), { onChange: load });
onAuthChange(load); // 로그인하면 계정의 확인 결과와 담은 공고가 반영된 목록으로 바꾼다
load();
