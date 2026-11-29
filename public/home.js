// 첫 화면: 회사 정보 입력 → 놓친 금액.
import { $, count, smooth } from './format.js';
import { renderHero } from './hero.js';
import { mountProfileForm } from './profileForm.js';
import { mountDashboard } from './dashboard.js';
import { fetchMe, fetchMeta, fetchReport, hasSavedProfile, isSignedIn, loadProfile, onAuthChange, openLogin, saveProfile, setTracked } from './session.js';

// 비회원으로 보낸 요청이 로그인 뒤의 요청보다 늦게 도착해도 화면을 덮어쓰지 않도록, 마지막 요청만 반영한다.
let latestCalculation = 0;
async function calculate() {
  const thisCalculation = ++latestCalculation;
  $('#form-error').textContent = '';
  try {
    const { report, profile } = await fetchReport({ view: 'summary' });
    if (thisCalculation !== latestCalculation) return;
    smooth(() => renderHero(report, profile, { isExample: !hasSavedProfile() }));
    if (isSignedIn()) showDashboard({ report });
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

// 로그인하면 첫 화면 위쪽이 "내 지원 현황"으로 바뀐다: 요약 숫자, 마감 캘린더, 다가오는 마감.
const dashboard = mountDashboard($('#dashboard'), {
  onTrack: async (noticeId, isTracked) => {
    await setTracked(noticeId, isTracked ? null : meta.trackStatuses[0]);
    await Promise.all([calculate(), loadActivity()]);
  },
});
const member = { report: null, activity: null };
function showDashboard(change) {
  Object.assign(member, change);
  if (member.report?.deadlines && member.activity) dashboard.update(member);
}
async function loadActivity() {
  const me = await fetchMe();
  showDashboard({ activity: me.activity });
  return me;
}
$('#hero-login').addEventListener('click', openLogin);

// 로그인하면 계정에 저장된 회사 정보로 다시 계산한다.
onAuthChange(async ({ token }) => {
  if (!token) return;
  const me = await loadActivity();
  if (!me.profile) return;
  const profile = { ...await loadProfile(), ...me.profile };
  saveProfile(profile);
  profileForm.fill(profile);
  calculate();
});

// 들어오자마자 놓친 금액을 보여준다. 숫자가 이 서비스의 첫인상이다.
calculate();
