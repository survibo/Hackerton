// 첫 화면: 놓친 금액, 지금 신청할 수 있는 공고, 월별 차트.
import { $, count, escapeHtml, formatKrw, formatKrwShort, windowLabel } from './format.js';

const COUNT_UP_MS = 600;
const CHART_HEIGHT_PX = 96;

/** 0에서 목표 금액까지 숫자를 올린다. 움직임을 줄이도록 설정한 사용자는 바로 보여준다. */
function countUp(element, target) {
  if (!element) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { element.textContent = formatKrw(target); return; }
  const startedAt = performance.now();
  const frame = (now) => {
    const progress = Math.min(1, (now - startedAt) / COUNT_UP_MS);
    const eased = 1 - (1 - progress) ** 3;
    element.textContent = formatKrw(Math.round((target * eased) / 10_000) * 10_000);
    if (progress < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

export const profileLine = (profile) =>
  `${escapeHtml(profile.region)} · ${escapeHtml(profile.industry)} · ${Number(profile.yearsInBusiness) < 0 ? '예비창업자' : `업력 ${escapeHtml(profile.yearsInBusiness)}년`} · 대표 만 ${escapeHtml(profile.ceoAge)}세`;

const noticesLink = (tab) => `/notices.html?tab=${tab}`;

const dDay = (daysLeft) => (daysLeft === 0 ? '오늘 마감' : `D-${daysLeft}`);

/** 놓친 금액: 이 서비스의 첫인상. 확정 금액을 크게, 추가 요건 하나만 확인하면 됐던 금액까지를 최대로. */
function missedBlock({ headline, missedFunding, missedConditional }) {
  if (!headline.maxKrw) {
    return `<h1 class="mt-2 text-4xl md:text-6xl font-extrabold leading-tight"><span class="loss tabular">${count(missedFunding.count + missedConditional.count)}건</span> 놓쳤습니다</h1>`;
  }
  const isRange = headline.confirmedKrw && headline.maxKrw > headline.confirmedKrw;
  const link = (tab, swatch, label) => `<a href="${noticesLink(tab)}" class="glass rounded-xl px-4 py-2.5 flex items-center gap-2 text-sm font-bold hover:bg-white/10"><span class="w-2.5 h-2.5 rounded-sm ${swatch}"></span>${label}</a>`;
  return `<h1 class="mt-2 font-extrabold leading-[1.05]">
      <span class="block text-xl md:text-2xl text-slate-200">자격이 됐는데 못 받은 지원금</span>
      <span id="hero-amount" class="loss tabular block mt-1 text-5xl sm:text-6xl md:text-7xl">${headline.confirmedKrw ? '' : '최대 '}${formatKrw(headline.confirmedKrw || headline.maxKrw)}</span>
      ${isRange ? `<span class="block mt-2 text-2xl md:text-4xl text-slate-200">~ 최대 <span class="loss tabular">${formatKrw(headline.maxKrw)}</span></span>` : ''}
    </h1>
    <div class="mt-5 flex flex-wrap gap-2">
      ${headline.confirmedCount ? link('missedFunding', 'bar-confirmed', `확정 ${count(headline.confirmedCount)}건`) : ''}
      ${headline.maxCount > headline.confirmedCount ? link('missedConditional', 'bar-conditional', `추가 요건 확인 시 ${count(headline.maxCount - headline.confirmedCount)}건`) : ''}
    </div>`;
}

/** 지금 신청할 수 있는 공고: 건수와 앞의 몇 건. */
function openBlock({ open }) {
  if (!open.count) return '';
  const rows = open.items.map(({ notice, daysLeft }) => `<li>
      <a href="${escapeHtml(notice.url)}" target="_blank" rel="noopener" class="glass rounded-xl px-4 py-2.5 flex items-center gap-3 hover:bg-white/10">
        <span class="shrink-0 rounded-md px-2 py-0.5 text-xs font-extrabold ${daysLeft <= 7 ? 'bg-[#e5484d] text-white' : 'bg-emerald-400 text-slate-900'}">${dDay(daysLeft)}</span>
        <span class="min-w-0 flex-1 truncate text-sm font-semibold">${escapeHtml(notice.title)}</span>
        <span class="shrink-0 text-sm tabular text-slate-300">${notice.maxAmountKrw ? formatKrw(notice.maxAmountKrw) : escapeHtml(notice.supportType ?? '')}</span>
      </a></li>`).join('');
  return `<a href="${noticesLink('open')}" class="mt-8 flex items-baseline gap-2 font-extrabold hover:underline underline-offset-4">
      지금 신청 가능 <span class="text-emerald-400 tabular">${count(open.count)}건</span> <span class="text-sm text-slate-300">전체 보기 →</span></a>
    <ul class="mt-3 space-y-2 max-w-2xl">${rows}</ul>`;
}

function resultHtml(report, profile, isExample) {
  const example = isExample ? '<span class="mr-2 rounded-md bg-amber-400 text-slate-900 px-2 py-0.5 text-xs font-extrabold align-middle">예시</span>' : '';
  const who = `<p class="text-sm md:text-base text-slate-300">${example}${profileLine(profile)} · ${windowLabel(report.windowDays)}</p>`;
  return `<div class="rise">${who}${missedBlock(report)}${openBlock(report)}</div>`;
}

/** 마감 월별 놓친 보조금. 확정 위에 조건부를 쌓고, 막대에 올리면 금액을 보여준다. */
function chartHtml(report) {
  const months = report.monthly;
  const peak = Math.max(...months.map((month) => month.confirmedKrw + month.conditionalKrw));
  if (!peak) return '';
  const px = (amount) => (amount ? Math.max(4, Math.round((amount / peak) * CHART_HEIGHT_PX)) : 0);

  const columns = months.map((month) => {
    const total = month.confirmedKrw + month.conditionalKrw;
    const label = `${Number(month.month.slice(5))}월`;
    const tip = `${month.month.slice(0, 4)}년 ${label} · 확정 ${formatKrw(month.confirmedKrw)} · 조건부 ${formatKrw(month.conditionalKrw)}`;
    return `<div class="bar-col relative flex-1 min-w-0 flex flex-col items-center justify-end" style="height:${CHART_HEIGHT_PX + 44}px" tabindex="0" aria-label="${tip}">
      <div class="bar-tip absolute bottom-full left-1/2 z-10 whitespace-nowrap rounded-lg bg-white text-slate-900 text-xs font-semibold px-2.5 py-1.5 shadow-xl">${tip}</div>
      <span class="text-[11px] tabular text-slate-300 mb-1 h-4">${total === peak ? formatKrwShort(total) : ''}</span>
      <div class="w-full max-w-[34px] flex flex-col gap-[2px]">
        ${month.conditionalKrw ? `<div class="bar-conditional rounded-t" style="height:${px(month.conditionalKrw)}px"></div>` : ''}
        ${month.confirmedKrw ? `<div class="bar-confirmed ${month.conditionalKrw ? '' : 'rounded-t'}" style="height:${px(month.confirmedKrw)}px"></div>` : ''}
        ${total ? '' : '<div class="h-[2px] bg-white/15"></div>'}
      </div>
      <span class="mt-1.5 text-[11px] text-slate-400 tabular">${label}</span>
    </div>`;
  }).join('');

  return `<div class="glass rounded-2xl p-5 rise">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="font-bold">월별 놓친 지원금</p>
      <p class="flex items-center gap-4 text-xs text-slate-300">
        <span class="flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bar-confirmed"></span>확정</span>
        <span class="flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bar-conditional"></span>조건부</span>
      </p>
    </div>
    <div class="mt-2 flex items-end gap-1.5 sm:gap-3">${columns}</div>
  </div>`;
}

export function renderHero(report, profile, { isExample = false } = {}) {
  $('#hero-result').innerHTML = resultHtml(report, profile, isExample);
  $('#hero-chart').innerHTML = chartHtml(report);
  const { confirmedKrw, maxKrw } = report.headline;
  if (confirmedKrw) countUp($('#hero-amount'), Math.min(confirmedKrw, maxKrw)); // "최대 " 접두어가 붙는 경우는 숫자를 올리지 않는다
}
