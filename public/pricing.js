// 요금: 플랜 버튼을 누르면 그 플랜의 화면으로 공고 목록을 보여준다 (결제 없음, 미리보기).
import { setPaid } from './session.js';

document.querySelector('#plans').addEventListener('click', (event) => {
  const plan = event.target.closest('[data-plan]')?.dataset.plan;
  if (!plan) return;
  setPaid(plan === 'paid');
  location.href = '/notices.html';
});
