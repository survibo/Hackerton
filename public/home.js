// 첫 화면: 회사 정보 입력 → 놓친 금액.
import { $, count } from './format.js';
import { renderHero } from './hero.js';
import { mountProfileForm } from './profileForm.js';
import { api, fetchMeta, fetchReport, hasSavedProfile, loadProfile, onAuthChange, saveProfile } from './session.js';

async function calculate() {
  $('#form-error').textContent = '';
  try {
    const { report, profile } = await fetchReport({ view: 'summary' });
    renderHero(report, profile, { isExample: !hasSavedProfile() });
    $('#data-badge').textContent = `실제 공고 ${count(report.scanned)}건 판정 완료 · 기준일 ${report.asOf}`;
  } catch (error) {
    $('#form-error').textContent = error.message;
  }
}

const meta = await fetchMeta();
$('#data-badge').textContent = `실제 공고 ${count(meta.noticeCount)}건 · 출처 ${count(meta.sourceCount)}곳 감시 중`;

const profileForm = await mountProfileForm($('#profile-form'), {
  submitLabel: '내가 놓친 금액 계산하기',
  onSubmit: () => {
    calculate();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },
});

// 로그인하면 계정에 저장된 회사 정보로 다시 계산한다.
onAuthChange(async ({ token }) => {
  if (!token) return;
  const me = await (await api('/api/me')).json();
  if (!me.profile) return;
  const profile = { ...await loadProfile(), ...me.profile };
  saveProfile(profile);
  profileForm.fill(profile);
  calculate();
});

// 들어오자마자 놓친 금액을 보여준다. 숫자가 이 서비스의 첫인상이다.
calculate();
