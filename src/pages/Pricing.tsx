import { Check } from 'lucide-react';
import { Link } from 'react-router';
import { FREE_DETAIL_COUNT } from '../../shared/constants.js';
import { PageHeader } from '../components/ui.js';
import { useMe } from '../lib/queries.js';

const FREE = [
  '놓친 지원금 합계와 월별 추이',
  '공고 전체 목록과 자격 판정 결과',
  `목록마다 앞의 ${FREE_DETAIL_COUNT}건은 조건별 판정 근거까지`,
  '공고 담기, 마감 전 재알림',
  '자격이 되는 새 공고 이메일 알림',
];
const PAID = [
  '무료 플랜의 모든 기능',
  '모든 공고의 조건별 판정 근거',
  '금액·대상·업종의 공고 원문 근거 문장',
  '조건 하나 차이 공고에서 무엇이 달랐는지',
];

function PlanCard({ name, price, note, features, current, highlighted = false }: {
  name: string; price: string; note: string; features: string[]; current: boolean; highlighted?: boolean;
}) {
  return (
    <section className={`card flex flex-col p-6 ${highlighted ? 'border-brand-500 ring-1 ring-brand-500' : ''}`}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">{name}</h2>
        {current && <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">사용 중</span>}
      </div>
      <p className="mt-3 text-3xl font-bold tracking-tight tabular-nums">{price}</p>
      <p className="mt-1 text-sm text-muted">{note}</p>
      <ul className="mt-5 flex-1 space-y-2.5">
        {features.map((feature) => (
          <li key={feature} className="flex gap-2 text-sm">
            <Check className="mt-0.5 size-4 shrink-0 text-brand-600" /> {feature}
          </li>
        ))}
      </ul>
      {highlighted
        ? <button className="btn-primary mt-6 w-full" disabled>결제 준비 중</button>
        : <Link to="/" className="btn-ghost mt-6 w-full">무료로 시작하기</Link>}
    </section>
  );
}

export function Pricing() {
  const plan = useMe().data?.plan ?? 'free';
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="요금" description="놓친 금액과 판정 결과는 무료로 볼 수 있습니다. 유료 플랜은 모든 공고의 판정 근거를 보여드립니다." />
      <div className="grid gap-4 sm:grid-cols-2">
        <PlanCard name="무료" price="0원" note="가입 없이도 바로 계산" features={FREE} current={plan === 'free'} />
        <PlanCard name="유료" price="준비 중" note="결제 기능을 준비하고 있습니다" features={PAID} current={plan === 'paid'} highlighted />
      </div>
      <p className="mt-6 text-xs leading-relaxed text-muted">
        자격 판정은 참고용입니다. 공고의 조건과 금액은 자동으로 추출하므로 틀릴 수 있으며, 신청 전에는 반드시 공고 원문을 확인해 주세요.
      </p>
    </div>
  );
}
