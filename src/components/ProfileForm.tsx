// 회사 정보 입력. 바꾼 값은 "다시 계산"을 눌러야 반영된다.
import { useEffect, useState, type FormEvent } from 'react';
import { INDUSTRIES, REGIONS } from '../../shared/constants.js';
import type { Profile } from '../../shared/types.js';

const PRE_FOUNDER = -1;
const YEAR_OPTIONS = [
  { value: PRE_FOUNDER, label: '예비창업자' },
  { value: 0, label: '1년 미만' },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((years) => ({ value: years, label: `${years}년 차` })),
  { value: 10, label: '10년 이상' },
];
const toYearOption = (years: number) => (years < 0 ? PRE_FOUNDER : Math.min(10, Math.floor(years)));

export function ProfileForm({ profile, onSubmit, busy = false }: { profile: Profile; onSubmit: (profile: Profile) => void; busy?: boolean }) {
  const [draft, setDraft] = useState(profile);
  useEffect(() => setDraft(profile), [profile]);

  const changed = JSON.stringify({ ...draft, yearsInBusiness: toYearOption(draft.yearsInBusiness) })
    !== JSON.stringify({ ...profile, yearsInBusiness: toYearOption(profile.yearsInBusiness) });

  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit({ ...draft, yearsInBusiness: toYearOption(draft.yearsInBusiness) });
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-3">
      <div>
        <label className="label" htmlFor="profile-region">소재지</label>
        <select id="profile-region" className="field" value={draft.region} onChange={(event) => setDraft({ ...draft, region: event.target.value })}>
          {REGIONS.map((region) => <option key={region}>{region}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="profile-industry">업종</label>
        <select id="profile-industry" className="field" value={draft.industry} onChange={(event) => setDraft({ ...draft, industry: event.target.value })}>
          {INDUSTRIES.map((industry) => <option key={industry}>{industry}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="profile-years">업력</label>
        <select id="profile-years" className="field" value={toYearOption(draft.yearsInBusiness)}
          onChange={(event) => setDraft({ ...draft, yearsInBusiness: Number(event.target.value) })}>
          {YEAR_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="profile-age">대표 나이 (만)</label>
        <input id="profile-age" className="field tabular-nums" type="number" min={15} max={90} required value={draft.ceoAge}
          onChange={(event) => setDraft({ ...draft, ceoAge: Number(event.target.value) })} />
      </div>
      <button className="btn-primary col-span-2" disabled={busy || !changed}>
        {changed ? '이 조건으로 다시 계산' : '현재 조건으로 계산됨'}
      </button>
    </form>
  );
}
