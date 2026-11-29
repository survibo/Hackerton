// 판정에 쓰는 내 조건: 회사 정보 네 가지와 추가 조건(회사 사실). 바꾸는 즉시 다시 판정한다.
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { COMPANY_FACTS, INDUSTRIES, REGIONS } from '../../shared/constants.js';
import { useAuth } from '../lib/auth.js';
import { useSettings, type Facts } from '../lib/settings.js';

const PRE_FOUNDER = -1;
const YEAR_OPTIONS = [
  { value: PRE_FOUNDER, label: '예비창업자' },
  { value: 0, label: '1년 미만' },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((years) => ({ value: years, label: `${years}년 차` })),
  { value: 10, label: '10년 이상' },
];
const toYearOption = (years: number) => (years < 0 ? PRE_FOUNDER : Math.min(10, Math.floor(years)));
const AGES = Array.from({ length: 76 }, (_, index) => index + 15);

const FACT_CHOICES: { value: boolean | null; label: string }[] = [
  { value: true, label: '예' },
  { value: false, label: '아니오' },
  { value: null, label: '모름' },
];

/** 회사 사실을 예/아니오/모름으로 답한다. */
export function FactsEditor({ facts, onChange, wide = false }: { facts: Facts; onChange: (facts: Facts) => void; wide?: boolean }) {
  const choose = (key: string, value: boolean | null) => {
    const { [key]: _removed, ...others } = facts;
    onChange(value === null ? others : { ...others, [key]: value });
  };
  return (
    <ul className={`grid gap-x-8 gap-y-2 ${wide ? 'sm:grid-cols-2' : ''}`}>
      {COMPANY_FACTS.map(({ key, label }) => (
        <li key={key} className="flex items-center justify-between gap-3">
          <span className="text-sm">{label}</span>
          <span className="inline-flex shrink-0 rounded-lg border border-line bg-white p-0.5" role="group" aria-label={label}>
            {FACT_CHOICES.map((choice) => {
              const selected = (facts[key] ?? null) === choice.value;
              return (
                <button key={choice.label} type="button" aria-pressed={selected} onClick={() => choose(key, choice.value)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${selected ? (choice.value === null ? 'bg-slate-200 text-slate-700' : 'bg-brand-600 text-white') : 'text-muted hover:text-ink'}`}>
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

/**
 * 내 조건 입력. wide는 넓은 자리(공고 화면)에서 한 줄로 펼친다.
 * children은 제목 오른쪽에 놓는다 (조회 기간 등).
 */
export function Conditions({ wide = false, children }: { wide?: boolean; children?: React.ReactNode }) {
  const { userId, enabled, openAuth } = useAuth();
  const { profile, setProfile, facts, setFacts } = useSettings();
  const [showFacts, setShowFacts] = useState(false);
  const answered = COMPANY_FACTS.filter(({ key }) => key in facts).length;

  return (
    <section className="card p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold">내 조건</h2>
          <p className="mt-0.5 text-xs text-muted">바꾸면 바로 다시 판정합니다.</p>
        </div>
        {children}
      </div>

      <div className={`grid grid-cols-2 gap-3 ${wide ? 'sm:grid-cols-4' : ''}`}>
        <div>
          <label className="label" htmlFor="profile-region">소재지</label>
          <select id="profile-region" className="field" value={profile.region} onChange={(event) => setProfile({ ...profile, region: event.target.value })}>
            {REGIONS.map((region) => <option key={region}>{region}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="profile-industry">업종</label>
          <select id="profile-industry" className="field" value={profile.industry} onChange={(event) => setProfile({ ...profile, industry: event.target.value })}>
            {INDUSTRIES.map((industry) => <option key={industry}>{industry}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="profile-years">업력</label>
          <select id="profile-years" className="field" value={toYearOption(profile.yearsInBusiness)}
            onChange={(event) => setProfile({ ...profile, yearsInBusiness: Number(event.target.value) })}>
            {YEAR_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="profile-age">대표 나이</label>
          <select id="profile-age" className="field tabular-nums" value={profile.ceoAge}
            onChange={(event) => setProfile({ ...profile, ceoAge: Number(event.target.value) })}>
            {AGES.map((age) => <option key={age} value={age}>만 {age}세</option>)}
          </select>
        </div>
      </div>

      <button type="button" aria-expanded={showFacts} onClick={() => setShowFacts(!showFacts)}
        className="mt-3 flex w-full items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 text-left text-sm font-medium hover:bg-brand-50">
        <span>
          추가 조건 답하기
          <span className="ml-1.5 text-xs font-normal text-muted">
            {answered ? `${COMPANY_FACTS.length}개 중 ${answered}개 답함` : '법인·여성 대표·특허 보유 등'}
          </span>
        </span>
        <ChevronDown className={`size-4 shrink-0 text-muted transition-transform ${showFacts ? 'rotate-180' : ''}`} />
      </button>
      {showFacts && (
        <div className="mt-3">
          <p className="mb-3 text-xs leading-relaxed text-muted">
            답해 두면 '확인 필요'와 '조건부로 놓침'에 있던 공고가 자격이 되는 쪽과 아닌 쪽으로 자동으로 나뉩니다. 모르는 항목은 그대로 두세요.
          </p>
          <FactsEditor facts={facts} onChange={setFacts} wide={wide} />
        </div>
      )}

      {enabled && !userId && (
        <p className="mt-3 text-xs text-muted">
          지금은 이 브라우저에만 저장됩니다. <button className="font-semibold text-brand-600 hover:underline" onClick={openAuth}>로그인</button>하면 계정에 저장되고, 자격이 되는 새 공고를 메일로 받습니다.
        </p>
      )}
    </section>
  );
}
