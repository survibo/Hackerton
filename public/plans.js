// 요금 안내 연동. app.js는 건드리지 않고 DOM(#paid-toggle, #notice-list)으로만 연결한다.
const toggle = document.querySelector('#paid-toggle');
const plans = document.querySelector('#plans');
const noticeList = document.querySelector('#notice-list');
const status = document.querySelector('#plan-status');

function syncStatus() {
  if (!status || !toggle) return;
  status.textContent = toggle.checked
    ? '현재 유료 플랜 미리보기가 켜져 있습니다. 실제 결제는 이루어지지 않습니다.'
    : '현재 무료 플랜 화면입니다.';
}

function setPaid(value) {
  if (!toggle || toggle.checked === value) { syncStatus(); return; }
  toggle.checked = value;
  toggle.dispatchEvent(new Event('change', { bubbles: true }));
  syncStatus();
}

// 잠금 문구 클릭 -> 요금 섹션으로 이동
noticeList?.addEventListener('click', (event) => {
  const lockMsg = event.target.closest('p');
  if (!lockMsg || !lockMsg.textContent.includes('🔒')) return;
  plans?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  plans?.classList.add('ring-2', 'ring-indigo-400');
  setTimeout(() => plans?.classList.remove('ring-2', 'ring-indigo-400'), 1800);
});
// 잠금 문구는 눈에 띄게 클릭 가능하도록 커서만 지정 (app.js 수정 없이 위임 처리)
noticeList?.addEventListener('mouseover', (event) => {
  const p = event.target.closest('p');
  if (p && p.textContent.includes('🔒')) p.style.cursor = 'pointer';
});

plans?.addEventListener('click', (event) => {
  const action = event.target.closest('[data-plan-action]')?.dataset.planAction;
  if (!action) return;
  if (action === 'preview-paid') {
    setPaid(true);
    document.querySelector('#report')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (action === 'preview-free') {
    setPaid(false);
  }
});

toggle?.addEventListener('change', syncStatus);
syncStatus();
