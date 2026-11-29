// 판정에 쓰는 내 조건: 회사 정보 네 가지와 추가 조건(회사 사실). 바꾸는 즉시 다시 판정한다.
import { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { COMPANY_FACTS, INDUSTRIES, INDUSTRY_HINTS, MAX_PROFILE_INDUSTRIES, REGIONS } from '../../shared/constants.js';
import type { Profile } from '../../shared/types.js';
import { useAuth } from '../lib/auth.js';
import { useSettings, type Facts } from '../lib/settings.js';
import { Modal } from './ui.js';

const PRE_FOUNDER = -1;
const YEAR_OPTIONS = [
  { value: PRE_FOUNDER, label: '예비창업자' },
  { value: 0, label: '1년 미만' },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((years) => ({ value: years, label: `${years}년 차` })),
  { value: 10, label: '10년 이상' },
];
const toYearOption = (years: number) => (years < 0 ? PRE_FOUNDER : Math.min(10, Math.floor(years)));
const yearLabel = (years: number) => YEAR_OPTIONS.find(({ value }) => value === toYearOption(years))!.label;
const MIN_AGE = 15;
const MAX_AGE = 90;

/** 나이는 직접 적는다. 범위 안의 값일 때만 반영하고, 자리를 뜨면 마지막으로 맞았던 값으로 되돌린다. */
function AgeInput({ value, onChange }: { value: number; onChange: (age: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <div className="relative">
      <input id="profile-age" className="field pr-9 tabular-nums" inputMode="numeric" value={text}
        onChange={(event) => {
          const next = event.target.value.replace(/\D/g, '').slice(0, 2);
          setText(next);
          const age = Number(next);
          if (age >= MIN_AGE && age <= MAX_AGE) onChange(age);
        }}
        onBlur={() => setText(String(value))} />
      <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-faint">세</span>
    </div>
  );
}

/** 업종은 여러 개 고를 수 있다. 하나는 꼭 남기고, 한도를 넘으면 더 고르지 못한다. */
function IndustryPicker({ value, onChange }: { value: string[]; onChange: (industries: string[]) => void }) {
  const full = value.length >= MAX_PROFILE_INDUSTRIES;
  const toggle = (industry: string) => {
    if (value.includes(industry)) return value.length > 1 && onChange(value.filter((picked) => picked !== industry));
    if (!full) onChange([...value, industry]);
  };
  return (
    <div className="col-span-2" role="group" aria-labelledby="profile-industries">
      <p className="label" id="profile-industries">업종 <span className="font-normal text-faint">· 해당하는 것을 {MAX_PROFILE_INDUSTRIES}개까지</span></p>
      <div className="flex flex-wrap gap-1.5">
        {INDUSTRIES.map((industry) => {
          const selected = value.includes(industry);
          return (
            <button key={industry} type="button" aria-pressed={selected} title={INDUSTRY_HINTS[industry]} disabled={!selected && full}
              onClick={() => toggle(industry)}
              className={`h-9 rounded-lg px-3 text-sm font-semibold transition-colors disabled:opacity-40 ${selected ? 'bg-brand-600 text-white' : 'bg-fill text-muted hover:text-ink'}`}>
              {industry}
            </button>
          );
        })}
      </div>
      <ul className="mt-2.5 space-y-0.5 text-[13px] leading-relaxed text-muted">
        {value.map((industry) => <li key={industry}><span className="font-semibold text-body">{industry}</span> — {INDUSTRY_HINTS[industry as keyof typeof INDUSTRY_HINTS]}</li>)}
      </ul>
    </div>
  );
}

/** 회사 정보 네 가지 */
export function ProfileFields({ profile, onChange }: { profile: Profile; onChange: (profile: Profile) => void }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-4">
      <div className="col-span-2 sm:col-span-1">
        <label className="label" htmlFor="profile-region">소재지</label>
        <select id="profile-region" className="field" value={profile.region} onChange={(event) => onChange({ ...profile, region: event.target.value })}>
          {REGIONS.map((region) => <option key={region}>{region}</option>)}
        </select>
      </div>
      <div className="hidden sm:block" />
      <IndustryPicker value={profile.industries} onChange={(industries) => onChange({ ...profile, industries })} />
      <div>
        <label className="label" htmlFor="profile-years">업력</label>
        <select id="profile-years" className="field" value={toYearOption(profile.yearsInBusiness)}
          onChange={(event) => onChange({ ...profile, yearsInBusiness: Number(event.target.value) })}>
          {YEAR_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="profile-age">대표 나이 (만)</label>
        <AgeInput value={profile.ceoAge} onChange={(ceoAge) => onChange({ ...profile, ceoAge })} />
      </div>
    </div>
  );
}

const FACT_CHOICES = [
  { value: true, label: '예' },
  { value: false, label: '아니오' },
];

/** 회사 사실을 예/아니오로 답한다. 고른 것을 다시 누르면 답을 지운다. */
export function FactsEditor({ facts, onChange }: { facts: Facts; onChange: (facts: Facts) => void }) {
  const choose = (key: string, value: boolean) => {
    const { [key]: current, ...others } = facts;
    onChange(current === value ? others : { ...others, [key]: value });
  };
  return (
    <ul className="divide-y divide-line">
      {COMPANY_FACTS.map(({ key, label }) => (
        <li key={key} className="flex items-center justify-between gap-3 py-2.5">
          <span className="text-[15px] text-body">{label}</span>
          <span className="flex shrink-0 gap-1.5" role="group" aria-label={label}>
            {FACT_CHOICES.map((choice) => {
              const selected = facts[key] === choice.value;
              return (
                <button key={choice.label} type="button" aria-pressed={selected} onClick={() => choose(key, choice.value)}
                  className={`h-8 min-w-14 rounded-lg px-3 text-sm font-semibold transition-colors ${selected ? 'bg-brand-600 text-white' : 'bg-fill text-muted hover:text-ink'}`}>
                  {choice.label}
                </button>
              );
            })}
          </span>
        </li>
      ))}
    </ul>
  );
}

export const FACTS_HINT = '해당하는 것만 답해 두면 ‘확인 필요’ 공고가 자동으로 정리됩니다. 모르는 항목은 비워 두세요.';

/** 지금 판정에 쓰는 조건을 한 줄로 보여주고, 누르면 고치는 창을 연다. */
export function ProfileBar() {
  const { userId, enabled, openAuth } = useAuth();
  const { profile, setProfile, facts, setFacts } = useSettings();
  const [open, setOpen] = useState(false);
  const answered = COMPANY_FACTS.filter(({ key }) => key in facts).length;
  const industries = profile.industries.length > 1 ? `${profile.industries[0]} 외 ${profile.industries.length - 1}` : profile.industries[0];
  const parts = [profile.region, industries, yearLabel(profile.yearsInBusiness), `만 ${profile.ceoAge}세`];

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
        className="card flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-brand-50/50 sm:px-5">
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium text-muted">내 조건</span>
          <span className="mt-0.5 block truncate text-[15px] font-semibold">
            {parts.join(' · ')}
            <span className="font-medium text-faint"> · 추가 조건 {answered ? `${answered}개` : '없음'}</span>
          </span>
        </span>
        <span className="btn-ghost btn-sm shrink-0"><SlidersHorizontal className="size-4" /> 수정</span>
      </button>

      {open && (
        <Modal title="내 조건" onClose={() => setOpen(false)}
          footer={<button className="btn-primary w-full" onClick={() => setOpen(false)}>완료</button>}>
          <p className="mb-4 text-sm text-muted">바꾸면 바로 다시 판정합니다.</p>
          <ProfileFields profile={profile} onChange={setProfile} />
          <h3 className="mt-7 text-[15px] font-bold">추가 조건</h3>
          <p className="mb-2 mt-1 text-sm leading-relaxed text-muted">{FACTS_HINT}</p>
          <FactsEditor facts={facts} onChange={setFacts} />
          {enabled && !userId && (
            <p className="mt-4 rounded-xl bg-fill px-4 py-3 text-sm text-muted">
              지금은 이 브라우저에만 저장됩니다. <button className="link" onClick={() => { setOpen(false); openAuth(); }}>로그인</button>하면 계정에 저장됩니다.
            </p>
          )}
        </Modal>
      )}
    </>
  );
}
