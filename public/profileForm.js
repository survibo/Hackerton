// 회사 정보 입력 폼. 첫 화면과 공고별 내역에서 같이 쓴다.
import { escapeHtml, windowLabel } from './format.js';
import { fetchMeta, loadProfile, saveProfile } from './session.js';

const PRE_FOUNDER_YEARS = -1;
const FIELDS = ['region', 'industry', 'yearsInBusiness', 'ceoAge', 'windowDays'];

const options = (list) => list.map(({ value, label }) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`).join('');

/**
 * @param form 비어 있는 <form>
 * @param {{submitLabel: string, onSubmit: (profile) => void}} options 저장한 뒤에 onSubmit을 부른다
 * @returns {{fill: (profile) => void}}
 */
export async function mountProfileForm(form, { submitLabel, onSubmit }) {
  const meta = await fetchMeta();
  const same = (value) => ({ value, label: value });
  form.innerHTML = `
    <div class="grid grid-cols-2 gap-3 text-sm">
      <label class="block font-semibold text-slate-700">지역<select name="region" class="field">${options(meta.regions.map(same))}</select></label>
      <label class="block font-semibold text-slate-700">업종<select name="industry" class="field">${options(meta.industries.map(same))}</select></label>
      <label class="block font-semibold text-slate-700">업력 (년)<input name="yearsInBusiness" type="number" min="0" max="50" step="0.5" required class="field disabled:bg-slate-100 disabled:text-slate-400"></label>
      <label class="block font-semibold text-slate-700">대표 나이 (만)<input name="ceoAge" type="number" min="15" max="99" required class="field"></label>
      <label class="col-span-2 -mt-1 flex items-center gap-2 text-slate-700 cursor-pointer"><input name="preFounder" type="checkbox" class="accent-slate-900"> 예비창업자</label>
      <label class="block font-semibold text-slate-700 col-span-2">조회 기간<select name="windowDays" class="field">${options(meta.windowOptions.map((days) => ({ value: days, label: windowLabel(days) })))}</select></label>
    </div>
    <button class="mt-4 w-full bg-[#e5484d] hover:bg-[#d13c41] disabled:opacity-60 text-white font-extrabold rounded-xl px-6 py-3 transition">${submitLabel}</button>`;

  // 서버는 업력이 음수면 예비창업자로 본다.
  const syncPreFounder = () => { form.yearsInBusiness.disabled = form.preFounder.checked; };
  form.preFounder.addEventListener('change', syncPreFounder);

  const fill = (profile) => {
    for (const field of FIELDS) if (profile[field] !== undefined) form[field].value = profile[field];
    form.preFounder.checked = Number(profile.yearsInBusiness) < 0;
    if (form.preFounder.checked) form.yearsInBusiness.value = 0;
    syncPreFounder();
  };
  fill(await loadProfile());

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { preFounder, ...profile } = Object.fromEntries(new FormData(form));
    if (form.preFounder.checked) profile.yearsInBusiness = PRE_FOUNDER_YEARS;
    saveProfile(profile);
    const button = form.querySelector('button');
    button.disabled = true;
    button.classList.add('busy');
    try { await onSubmit(profile); } finally { button.disabled = false; button.classList.remove('busy'); }
  });
  return { fill };
}
