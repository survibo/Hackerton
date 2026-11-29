// 화면 로직: 프로필 입력 → 리포트 표시, 알림 내역 주기적 갱신.

const FREE_DETAIL_COUNT = 3; // 무료 플랜에서 판정 근거를 보여주는 공고 수
const ALERT_POLL_MS = 3000;

const TABS = [
  { key: 'missedFunding', label: '놓친 지원금', tone: 'red', caption: '자격이 됐지만 이미 마감된 자금 지원' },
  { key: 'missedOther', label: '놓친 기회', tone: 'slate', caption: '마감된 교육·공간·행사 (금액 없음)' },
  { key: 'open', label: '신청 가능', tone: 'emerald', caption: '자격 충족, 접수 중' },
  { key: 'needsCheck', label: '확인 필요', tone: 'amber', caption: '일부 조건을 공고에서 확인하지 못함' },
];
const TONE = {
  red: { text: 'text-red-600', bg: 'bg-red-50 border-red-200' },
  slate: { text: 'text-slate-600', bg: 'bg-white border-slate-200' },
  emerald: { text: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-200' },
  amber: { text: 'text-amber-600', bg: 'bg-amber-50 border-amber-200' },
};
const VERDICT_STYLE = {
  충족: 'bg-emerald-100 text-emerald-700',
  미충족: 'bg-red-100 text-red-700',
  '확인 필요': 'bg-amber-100 text-amber-700',
};
const WINDOW_LABEL = { 30: '최근 30일', 90: '최근 90일', 365: '최근 1년' };

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function formatKrw(amount) {
  if (!amount) return '0원';
  const eok = Math.floor(amount / 100_000_000);
  const man = Math.round((amount % 100_000_000) / 10_000);
  const parts = [];
  if (eok) parts.push(`${eok.toLocaleString('ko-KR')}억`);
  if (man) parts.push(`${man.toLocaleString('ko-KR')}만`);
  return `${parts.join(' ')} 원`;
}

const state = { report: null, tab: 'missedFunding', paid: false };

// ---------- 입력 폼 ----------

function fillSelect(select, options, selected) {
  select.innerHTML = options
    .map(({ value, label }) => `<option value="${escapeHtml(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${escapeHtml(label)}</option>`)
    .join('');
}

function initForm(meta) {
  const form = $('#profile-form');
  const same = (value) => ({ value, label: value });
  fillSelect(form.region, meta.regions.map(same), meta.defaultProfile.region);
  fillSelect(form.industry, meta.industries.map(same), meta.defaultProfile.industry);
  fillSelect(form.windowDays, meta.windowOptions.map((days) => ({ value: days, label: WINDOW_LABEL[days] ?? `${days}일` })), 365);
  form.yearsInBusiness.value = meta.defaultProfile.yearsInBusiness;
  form.ceoAge.value = meta.defaultProfile.ceoAge;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    $('#form-error').textContent = '';
    const response = await fetch('/api/report', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    if (!response.ok) {
      $('#form-error').textContent = (await response.json()).error ?? '조회에 실패했습니다.';
      return;
    }
    state.report = await response.json();
    state.tab = 'missedFunding';
    renderReport();
  });
}

// ---------- 리포트 ----------

function summaryCard(tab, group, windowDays) {
  const tone = TONE[tab.tone];
  const { grant, otherCash } = group;
  const amountLine = grant.amountKnownCount
    ? `<p class="text-2xl font-bold ${tone.text}">${formatKrw(grant.totalMaxAmountKrw)}</p>
       <p class="text-xs text-slate-500">보조금 한도 합계(최대) · 금액이 명시된 ${grant.amountKnownCount}건 기준</p>`
    : '';
  // 투자·융자·상금은 받는 돈의 성격이 달라서 합계에 넣지 않고 따로 적는다.
  const otherLine = otherCash.filter((totals) => totals.amountKnownCount)
    .map((totals) => `${totals.type} 최대 ${formatKrw(totals.totalMaxAmountKrw)}(${totals.amountKnownCount}건)`).join(' · ');
  const scope = tab.key.startsWith('missed') ? `${WINDOW_LABEL[windowDays] ?? `${windowDays}일`} · ` : '';
  return `<div class="rounded-xl border p-5 ${tone.bg}">
    <p class="text-sm font-semibold">${tab.label} <span class="${tone.text}">${group.count}건</span></p>
    ${amountLine}
    ${otherLine ? `<p class="text-xs text-slate-600 mt-1">별도: ${otherLine}</p>` : ''}
    <p class="text-xs text-slate-500 mt-1">${scope}${tab.caption}</p>
  </div>`;
}

const deadlineLabel = (item) =>
  item.daysLeft < 0 ? `${-item.daysLeft}일 전 마감` : item.daysLeft === 0 ? '오늘 마감' : `마감 D-${item.daysLeft}`;

function checkChips(checks) {
  return checks.map((check) =>
    `<span class="inline-block rounded-full px-2 py-0.5 text-xs ${VERDICT_STYLE[check.verdict]}" title="${escapeHtml(check.reason)}">${escapeHtml(check.name)} ${escapeHtml(check.verdict)}</span>`).join(' ');
}

function detailBlock(item) {
  const { evidence = {} } = item.notice;
  const reasons = item.checks.map((check) => `<li><b>${escapeHtml(check.name)}</b> ${escapeHtml(check.reason)}</li>`).join('');
  const quotes = [['신청 대상', evidence.target], ['업종', evidence.industry], ['금액', evidence.amount]]
    .filter(([, quote]) => quote)
    .map(([label, quote]) => `<li><b>${label} 근거</b> “${escapeHtml(quote)}”</li>`).join('');
  return `<ul class="mt-2 text-xs text-slate-600 space-y-0.5">${reasons}${quotes}</ul>`;
}

function noticeRow(item, index) {
  const { notice } = item;
  const locked = !state.paid && index >= FREE_DETAIL_COUNT;
  const type = notice.supportType ?? '유형 미확인';
  const amount = notice.maxAmountKrw ? `${type} 최대 ${formatKrw(notice.maxAmountKrw)}`
    : notice.supportType === '비현금' ? '비현금 지원' : `${type} · 금액 미기재`;
  return `<li class="px-5 py-4">
    <div class="flex flex-wrap items-baseline justify-between gap-x-4">
      <a href="${escapeHtml(notice.url)}" target="_blank" rel="noopener" class="font-medium hover:underline">${escapeHtml(notice.title)}</a>
      <span class="text-sm font-semibold whitespace-nowrap">${amount}</span>
    </div>
    <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(notice.org ?? '')} · ${escapeHtml(notice.category ?? '')} · ${escapeHtml(notice.applyEnd)} (${deadlineLabel(item)}) · 출처 ${escapeHtml(notice.source)}</p>
    <div class="mt-2">${checkChips(item.checks)}</div>
    <div class="relative">
      <div class="${locked ? 'locked' : ''}">${detailBlock(item)}</div>
      ${locked ? '<p class="absolute inset-0 flex items-center justify-center text-xs font-semibold text-indigo-700">🔒 판정 근거와 금액 근거는 유료 플랜에서 볼 수 있습니다</p>' : ''}
    </div>
  </li>`;
}

function renderReport() {
  const { report } = state;
  if (!report) return;
  $('#report').classList.remove('hidden');
  $('#summary').innerHTML = TABS.map((tab) => summaryCard(tab, report[tab.key], report.windowDays)).join('');
  $('#tabs').innerHTML = TABS.map((tab) =>
    `<button data-tab="${tab.key}" class="px-3 py-2 border-b-2 ${state.tab === tab.key ? 'border-indigo-600 font-semibold' : 'border-transparent text-slate-500'}">${tab.label} ${report[tab.key].count}</button>`).join('');
  const items = report[state.tab].items;
  $('#notice-list').innerHTML = items.length
    ? items.map(noticeRow).join('')
    : '<li class="px-5 py-8 text-center text-sm text-slate-500">해당하는 공고가 없습니다.</li>';
  $('#data-badge').textContent = `K-Startup 공식 API 실제 공고 · 기준일 ${report.asOf} · 판정한 공고 ${report.scanned.toLocaleString('ko-KR')}건`;
}

$('#tabs').addEventListener('click', (event) => {
  const tab = event.target.closest('[data-tab]')?.dataset.tab;
  if (tab) { state.tab = tab; renderReport(); }
});
$('#paid-toggle').addEventListener('change', (event) => { state.paid = event.target.checked; renderReport(); });

// ---------- 실시간 감시와 알림 ----------

const timeLabel = (iso) => (iso ? new Date(iso).toLocaleTimeString('ko-KR') : '-');

function renderWatching(targets) {
  $('#watching').innerHTML = targets.map((target) => `<li>
    <a href="${escapeHtml(target.url)}" target="_blank" rel="noopener" class="font-medium hover:underline">${escapeHtml(target.name)}</a>
    <p class="text-xs ${target.lastError ? 'text-red-600' : 'text-slate-500'}">
      ${target.lastError ? `확인 실패: ${escapeHtml(target.lastError)}` : `마지막 확인 ${timeLabel(target.lastCheckedAt)} · ${target.intervalMs / 1000}초 간격 · 글 ${target.seenCount}개`}
    </p></li>`).join('');
}

function renderAlerts(alerts) {
  $('#alerts').innerHTML = alerts.length ? alerts.map((entry) => {
    const delivery = !entry.notified ? '자격 미충족이라 발송하지 않음'
      : entry.deliveries.length === 0 ? '알림 채널 미설정'
      : entry.deliveries.map((d) => `${d.channel} ${d.ok ? '발송 완료' : '발송 실패'}`).join(', ');
    return `<li class="border rounded-lg p-3">
      <p class="font-semibold">${escapeHtml(entry.alert.title)}</p>
      <a href="${escapeHtml(entry.post.url)}" target="_blank" rel="noopener" class="hover:underline">${escapeHtml(entry.post.title)}</a>
      <div class="mt-1">${checkChips(entry.checks)}</div>
      <p class="text-xs text-slate-500 mt-1">${timeLabel(entry.at)} · ${escapeHtml(entry.source)} · ${delivery}${entry.error ? ` · ${escapeHtml(entry.error)}` : ''}</p>
    </li>`;
  }).join('') : '<li class="text-slate-500 text-sm">아직 새 공고가 없습니다.</li>';
}

async function pollAlerts() {
  try {
    const { alerts, watching } = await (await fetch('/api/alerts')).json();
    renderWatching(watching);
    renderAlerts(alerts);
  } catch { /* 다음 주기에 다시 시도 */ }
}

// ---------- 시작 ----------

const meta = await (await fetch('/api/meta')).json();
initForm(meta);
$('#data-badge').textContent = `K-Startup 공식 API 실제 공고 ${meta.noticeCount.toLocaleString('ko-KR')}건 · 기준일 ${meta.asOf}`;
$('#channel-hint').textContent = meta.channels.length ? `알림 채널: ${meta.channels.join(', ')}` : '알림 채널이 설정되지 않았습니다. 화면의 알림 내역에만 표시됩니다.';
pollAlerts();
setInterval(pollAlerts, ALERT_POLL_MS);
