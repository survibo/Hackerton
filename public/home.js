// 첫 화면: 회사 정보 입력 → 놓친 금액.
import { $, count, smooth } from './format.js';
import { renderHero } from './hero.js';
import { mountProfileForm } from './profileForm.js';
import { fetchMe, fetchMeta, fetchReport, hasSavedProfile, loadProfile, onAuthChange, saveProfile } from './session.js';

// 비회원으로 보낸 요청이 로그인 뒤의 요청보다 늦게 도착해도 화면을 덮어쓰지 않도록, 마지막 요청만 반영한다.
let latestCalculation = 0;
async function calculate() {
  const thisCalculation = ++latestCalculation;
  $('#form-error').textContent = '';
  try {
    const { report, profile } = await fetchReport({ view: 'summary' });
    if (thisCalculation !== latestCalculation) return;
    smooth(() => renderHero(report, profile, { isExample: !hasSavedProfile() }));
    $('#data-badge').textContent = `공고 ${count(report.scanned)}건 판정 · ${report.asOf}`;
  } catch (error) {
    $('#form-error').textContent = error.message;
  }
}

const meta = await fetchMeta();
$('#data-badge').textContent = `공고 ${count(meta.noticeCount)}건 · 출처 ${count(meta.sourceCount)}곳`;

const profileForm = await mountProfileForm($('#profile-form'), {
  submitLabel: '조회하기',
  onSubmit: () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return calculate();
  },
});

/** 로그인한 사용자에게만: 지난 방문 뒤에 새로 뜬 자격 공고와, 담아 둔 공고의 다음 마감. */
function renderMemberStrip(activity) {
  const chip = (href, html) => `<a href="${href}" class="glass rounded-full px-3 py-1.5 font-semibold hover:bg-white/10">${html}</a>`;
  const deadline = activity?.nextDeadlineDays;
  $('#member-strip').innerHTML = [
    activity?.newAlerts ? chip('/live.html', `지난 방문 이후 새 공고 <b class="text-emerald-400 tabular">${count(activity.newAlerts)}건</b>`) : '',
    activity?.trackedCount ? chip('/notices.html?tab=tracked', `담은 공고 <b class="tabular">${count(activity.trackedCount)}건</b>${
      deadline === null ? '' : ` · 다음 마감 <b class="text-[#ff8a8e] tabular">${deadline === 0 ? '오늘' : `D-${deadline}`}</b>`}`) : '',
  ].join('');
}

// 로그인하면 계정에 저장된 회사 정보로 다시 계산한다.
onAuthChange(async ({ token }) => {
  if (!token) return renderMemberStrip(null);
  const me = await fetchMe();
  renderMemberStrip(me.activity);
  if (!me.profile) return;
  const profile = { ...await loadProfile(), ...me.profile };
  saveProfile(profile);
  profileForm.fill(profile);
  calculate();
});

// 들어오자마자 놓친 금액을 보여준다. 숫자가 이 서비스의 첫인상이다.
calculate();
