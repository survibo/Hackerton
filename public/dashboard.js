// 로그인한 사용자의 첫 화면: 요약 숫자, 마감 캘린더, 다가오는 마감 목록.
import { count, escapeHtml, formatKrw } from './format.js';

const UPCOMING_COUNT = 7;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
// 일정 종류별 표시. 캘린더 칸의 배지와 목록의 표시가 같은 색을 쓴다.
const KIND = {
  tracked: { label: '담은 공고', badge: 'bg-amber-400 text-slate-900', dot: 'bg-amber-400' },
  open: { label: '신청 가능', badge: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500' },
  check: { label: '확인 필요', badge: 'bg-slate-100 text-slate-600', dot: 'bg-slate-300' },
};
const KINDS = Object.keys(KIND);

const WEEKS_SHOWN = 5; // 이번 주부터 5주. 달력 한 달을 그대로 그리면 월말에는 지난 날짜만 보인다
const DAY_MS = 86_400_000;
const addDays = (isoDate, days) => new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const weekStartOf = (isoDate) => addDays(isoDate, -new Date(`${isoDate}T00:00:00Z`).getUTCDay()); // 그 주의 일요일
const dayLabel = (isoDate) => `${Number(isoDate.slice(5, 7))}월 ${Number(isoDate.slice(8))}일`;
const dDay = (daysLeft) => (daysLeft < 0 ? '마감' : daysLeft === 0 ? '오늘' : `D-${daysLeft}`);

// ---------- 요약 숫자 ----------

function tilesHtml({ report, activity }) {
  const next = activity.nextDeadlineDays;
  const tile = (href, label, value, note, tone = 'text-slate-900') => `
    <a href="${href}" class="bg-white rounded-2xl border border-slate-200 p-4 hover:border-slate-400 transition">
      <p class="text-xs font-semibold text-slate-500">${label}</p>
      <p class="mt-1 text-3xl font-extrabold tabular ${tone}">${count(value)}<span class="text-base font-bold text-slate-500">건</span></p>
      <p class="mt-0.5 text-xs text-slate-500 h-4">${note}</p>
    </a>`;
  return [
    tile('/live.html', '지난 방문 이후 새 공고', activity.newAlerts, '', activity.newAlerts ? 'text-emerald-600' : 'text-slate-900'),
    tile('/notices.html?tab=open', '지금 신청 가능', report.open.count, ''),
    tile('/notices.html?tab=tracked', '담은 공고', activity.trackedCount, next === null ? '' : `다음 마감 ${dDay(next)}`),
    tile('/notices.html?tab=needsCheck', '조건 확인이 남은 공고', report.needsCheck.count, ''),
  ].join('');
}

// ---------- 캘린더 ----------

function calendarHtml({ entries, asOf, start, selected }) {
  const byDay = new Map();
  for (const entry of entries) byDay.set(entry.applyEnd, [...(byDay.get(entry.applyEnd) ?? []), entry]);
  const dates = Array.from({ length: WEEKS_SHOWN * 7 }, (_, index) => addDays(start, index));

  const cell = (date, index) => {
    const dayEntries = byDay.get(date) ?? [];
    const badges = KINDS.map((kind) => {
      const total = dayEntries.filter((entry) => entry.kind === kind).length;
      return total ? `<span class="block rounded px-1 text-[11px] font-bold leading-5 truncate ${KIND[kind].badge}">${kind === 'tracked' ? '★ ' : ''}${count(total)}<span class="hidden sm:inline"> ${KIND[kind].label}</span></span>` : '';
    }).join('');
    const day = Number(date.slice(8));
    const number = index === 0 || day === 1 ? `${Number(date.slice(5, 7))}/${day}` : day; // 달이 바뀌는 칸에는 월을 함께 적는다
    const tone = date === selected ? 'border-slate-900 ring-1 ring-slate-900' : date === asOf ? 'border-[#e5484d]' : 'border-slate-100';
    return `<button type="button" data-day="${date}" ${dayEntries.length ? '' : 'disabled'} aria-pressed="${date === selected}"
      class="min-h-[4.5rem] sm:min-h-[5.25rem] rounded-xl border ${tone} p-1.5 text-left ${dayEntries.length ? 'bg-white hover:border-slate-400' : 'bg-slate-50/60'} ${date < asOf ? 'opacity-40' : ''}">
      <span class="block text-xs font-bold ${date === asOf ? 'text-[#e5484d]' : 'text-slate-600'}">${number}${date === asOf ? ' 오늘' : ''}</span>
      <span class="mt-1 space-y-0.5 block">${badges}</span>
    </button>`;
  };

  const legend = KINDS.map((kind) => `<span class="flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm ${KIND[kind].dot}"></span>${KIND[kind].label}</span>`).join('');
  const navButton = (by, label, glyph) => `<button type="button" data-week-shift="${by}" aria-label="${label}" class="w-8 h-8 rounded-lg border border-slate-300 hover:bg-slate-50 font-bold">${glyph}</button>`;
  return `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        ${navButton(-WEEKS_SHOWN, '이전', '‹')}
        <h2 class="text-lg font-extrabold tabular">마감 캘린더 <span class="text-sm font-semibold text-slate-500">${dayLabel(dates[0])} ~ ${dayLabel(dates.at(-1))}</span></h2>
        ${navButton(WEEKS_SHOWN, '다음', '›')}
      </div>
      <p class="flex flex-wrap items-center gap-3 text-xs text-slate-600">${legend}</p>
    </div>
    <div class="mt-3 grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-400">${WEEKDAYS.map((day) => `<span>${day}</span>`).join('')}</div>
    <div class="mt-1 grid grid-cols-7 gap-1">${dates.map(cell).join('')}</div>`;
}

// ---------- 마감 목록 ----------

function listHtml({ entries, selected }) {
  const shown = selected
    ? entries.filter((entry) => entry.applyEnd === selected)
    : entries.filter((entry) => entry.daysLeft >= 0)
      .sort((x, y) => (y.kind === 'tracked') - (x.kind === 'tracked')) // 담은 공고를 맨 위에, 그 안에서는 마감순 그대로
      .slice(0, UPCOMING_COUNT);
  const title = selected ? `${dayLabel(selected)} 마감 ${count(shown.length)}건` : '다가오는 마감';

  const row = (entry) => {
    const isTracked = entry.kind === 'tracked';
    const amount = entry.maxAmountKrw ? formatKrw(entry.maxAmountKrw) : entry.supportType ?? '';
    const urgent = entry.daysLeft >= 0 && entry.daysLeft <= 7;
    return `<li class="flex items-start gap-2.5 py-2.5">
      <span class="shrink-0 w-12 text-center rounded-md py-0.5 text-xs font-extrabold ${entry.daysLeft < 0 ? 'bg-slate-200 text-slate-500' : urgent ? 'bg-[#e5484d] text-white' : 'bg-emerald-100 text-emerald-800'}">${dDay(entry.daysLeft)}</span>
      <div class="min-w-0 flex-1">
        <a href="${escapeHtml(entry.url)}" target="_blank" rel="noopener" class="block text-sm font-bold leading-snug hover:underline line-clamp-2">${escapeHtml(entry.title)}</a>
        <p class="mt-0.5 text-xs text-slate-500">${isTracked ? escapeHtml(entry.status) : KIND[entry.kind].label}${amount ? ` · ${escapeHtml(amount)}` : ''}</p>
      </div>
      <button type="button" data-track="${escapeHtml(entry.id)}" data-tracked="${isTracked}" aria-label="${isTracked ? '담기 취소' : '담기'}" title="${isTracked ? '담기 취소' : '담기'}"
        class="shrink-0 w-8 h-8 rounded-lg border text-base leading-none ${isTracked ? 'border-amber-300 bg-amber-50 text-amber-500' : 'border-slate-300 text-slate-400 hover:text-amber-500 hover:border-amber-300'}">${isTracked ? '★' : '☆'}</button>
    </li>`;
  };

  return `
    <div class="flex items-center justify-between gap-2">
      <h2 class="font-extrabold">${title}</h2>
      ${selected ? '<button type="button" data-day="" class="text-xs font-semibold text-slate-500 hover:text-slate-900 underline underline-offset-2">전체 보기</button>' : ''}
    </div>
    ${shown.length
      ? `<ul class="mt-1 divide-y divide-slate-100">${shown.map(row).join('')}</ul>`
      : '<p class="mt-4 text-sm text-slate-500">예정된 마감이 없습니다.</p>'}`;
}

/**
 * @param root 요약(#dash-tiles), 캘린더(#dash-calendar), 목록(#dash-list)을 품은 요소
 * @param {{onTrack: (noticeId: string, isTracked: boolean) => void}} handlers 별 버튼을 눌렀을 때
 * @returns {{update: (data: {report: object, activity: object}) => void}}
 */
export function mountDashboard(root, { onTrack }) {
  const state = { data: null, start: null, selected: null };
  const part = (name) => root.querySelector(`#dash-${name}`);

  function render() {
    const { report } = state.data;
    const view = { entries: report.deadlines, asOf: report.asOf, start: state.start, selected: state.selected };
    part('tiles').innerHTML = tilesHtml(state.data);
    part('calendar').innerHTML = calendarHtml(view);
    part('list').innerHTML = listHtml(view);
  }

  root.addEventListener('click', (event) => {
    const shift = event.target.closest('[data-week-shift]');
    const day = event.target.closest('[data-day]');
    const track = event.target.closest('[data-track]');
    if (shift) state.start = addDays(state.start, Number(shift.dataset.weekShift) * 7);
    else if (day) state.selected = day.dataset.day === state.selected ? null : day.dataset.day || null;
    else if (track) return onTrack(track.dataset.track, track.dataset.tracked === 'true');
    else return;
    render();
  });

  return {
    update(data) {
      state.data = data;
      state.start ??= weekStartOf(data.report.asOf);
      render();
    },
  };
}
