// 첫 화면의 "놓친 금액" 영역: 큰 숫자, 확정~최대 범위, 월별 차트.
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

/** 확정 금액과 조건부 금액을 나란히. 큰 숫자가 어떻게 만들어졌는지 바로 아래에서 밝힌다. */
function rangeRow({ headline }) {
  const tile = (tab, swatch, label, amount, note) => `<a href="${noticesLink(tab)}" class="glass rounded-2xl p-4 hover:bg-white/10 transition">
      <p class="flex items-center gap-2 text-xs font-semibold text-slate-300"><span class="w-2.5 h-2.5 rounded-sm ${swatch}"></span>${label}</p>
      <p class="mt-1 text-2xl font-extrabold tabular">${amount}</p>
      <p class="text-xs text-slate-400 mt-0.5">${note}</p>
    </a>`;
  return `<div class="mt-6 grid sm:grid-cols-2 gap-3 max-w-2xl">
    ${tile('missedFunding', 'bar-confirmed', '확정 · 모든 조건 충족', formatKrw(headline.confirmedKrw), `금액이 명시된 보조금 ${count(headline.confirmedCount)}건`)}
    ${tile('missedConditional', 'bar-conditional', '조건부 · 추가 요건 하나만 맞았다면', `+ ${formatKrw(headline.maxKrw - headline.confirmedKrw)}`, `추가 요건 하나만 확인하면 되는 보조금 ${count(headline.maxCount - headline.confirmedCount)}건`)}
  </div>`;
}

function actions(report) {
  return `<div class="mt-6 flex flex-wrap items-center gap-3">
    <a href="${noticesLink('missedFunding')}" class="rounded-xl bg-white text-slate-900 font-bold px-5 py-3 hover:bg-slate-100">어떤 공고였는지 보기 →</a>
    <a href="${noticesLink('open')}" class="rounded-xl glass font-bold px-5 py-3 hover:bg-white/10">아직 신청할 수 있는 공고 <span class="text-emerald-400 tabular">${count(report.open.count)}건</span></a>
    <a href="${noticesLink('nearMiss')}" class="text-sm text-slate-300 underline underline-offset-4 hover:text-white">조건 하나만 달랐던 공고 ${count(report.nearMiss.count)}건</a>
  </div>`;
}

function resultHtml(report, profile, isExample) {
  const { headline } = report;
  const example = isExample ? '<span class="mr-2 rounded-md bg-amber-400 text-slate-900 px-2 py-0.5 text-xs font-extrabold align-middle">예시 회사</span>' : '';
  const who = `<p class="text-sm md:text-base text-slate-300">${example}${profileLine(profile)} 회사가 <b class="text-white">${windowLabel(report.windowDays)}</b> 동안</p>`;

  if (!headline.maxKrw) {
    const missed = report.missedFunding.count + report.missedConditional.count;
    return `<div class="rise">${who}
      <h1 class="mt-2 text-4xl md:text-6xl font-extrabold leading-tight"><span class="loss tabular">${count(missed)}건</span>의 자금 지원을 놓쳤습니다</h1>
      <p class="mt-3 text-sm text-slate-400">본문에 금액이 명시된 보조금은 없었습니다. 조회 기간을 넓히면 더 많은 공고를 판정합니다.</p>
      ${actions(report)}</div>`;
  }

  const isRange = headline.confirmedKrw && headline.maxKrw > headline.confirmedKrw;
  return `<div class="rise">${who}
    <h1 class="mt-2 font-extrabold leading-[1.05]">
      <span class="block text-xl md:text-2xl text-slate-200">자격이 됐는데 못 받은 지원금</span>
      ${isRange
        ? `<span id="hero-amount" class="loss tabular block mt-1 text-5xl sm:text-6xl md:text-7xl">${formatKrw(headline.confirmedKrw)}</span>
           <span class="block mt-2 text-2xl md:text-4xl text-slate-200">~ 최대 <span class="loss tabular">${formatKrw(headline.maxKrw)}</span></span>`
        : `<span id="hero-amount" class="loss tabular block mt-1 text-5xl sm:text-6xl md:text-7xl">${headline.confirmedKrw ? '' : '최대 '}${formatKrw(headline.maxKrw)}</span>`}
    </h1>
    ${rangeRow(report)}
    ${actions(report)}
  </div>`;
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
      <p class="font-bold">마감 월별로 지나간 지원금</p>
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
  // 숫자를 올리는 것은 접두어 없이 금액만 있는 경우로 한정한다 ("최대 " 접두어가 있으면 그대로 둔다).
  if (confirmedKrw) countUp($('#hero-amount'), Math.min(confirmedKrw, maxKrw));
}
