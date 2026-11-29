// 회사 상세 정보: 예/아니오로 답하는 회사 사실. 계정에 저장되고, 답한 만큼 "확인 필요" 공고가 자동으로 판정된다.
import { escapeHtml } from './format.js';
import { fetchMe, fetchMeta, isSignedIn, onAuthChange, openLogin, saveFacts } from './session.js';

const ANSWERS = [{ value: true, label: '예' }, { value: false, label: '아니오' }];

/**
 * @param container 비어 있는 요소
 * @param {{onChange: () => void}} options 저장한 뒤에 부른다 (목록을 다시 판정하도록)
 */
export async function mountFactsPanel(container, { onChange }) {
  const { companyFacts } = await fetchMeta();
  let facts = {};

  const button = (fact, answer) => {
    const active = facts[fact.key] === answer.value;
    return `<button type="button" data-fact="${fact.key}" data-value="${answer.value}" aria-pressed="${active}"
      class="rounded-md border px-2 py-0.5 text-xs font-semibold ${active ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-300 hover:border-slate-500'}">${answer.label}</button>`;
  };
  const render = () => {
    container.innerHTML = `<ul class="space-y-1.5 text-sm">${companyFacts.map((fact) => `
      <li class="flex items-center justify-between gap-2">
        <span class="text-slate-700">${escapeHtml(fact.label)}</span>
        <span class="flex gap-1 shrink-0">${ANSWERS.map((answer) => button(fact, answer)).join('')}</span>
      </li>`).join('')}</ul>`;
  };

  container.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-fact]');
    if (!target) return;
    if (!isSignedIn()) return openLogin();
    const { fact } = target.dataset;
    const value = target.dataset.value === 'true';
    const { [fact]: previous, ...others } = facts;
    facts = previous === value ? others : { ...others, [fact]: value }; // 같은 답을 다시 누르면 지운다
    render();
    await saveFacts(facts);
    onChange();
  });

  onAuthChange(async ({ token }) => {
    facts = token ? (await fetchMe()).facts ?? {} : {};
    render();
  });
  render();
}
