import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { FREE_DETAIL_COUNT } from '../../shared/constants.js';
import { PageHeader } from '../components/ui.js';
import { useAuth } from '../lib/auth.js';
import { useMe } from '../lib/queries.js';

// 그로블 결제창 주소. VITE_GROBLE_URL로 바꿀 수 있고, 빈 값을 넣으면 결제 버튼을 잠근다.
const CHECKOUT_URL: string = import.meta.env.VITE_GROBLE_URL ?? 'https://groble.im/payment/mKmcrA';
const PRICE = '2,000원';
const RETRY_MS = 2000;
const MAX_TRIES = 15;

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

function PlanCard({ name, price, note, features, current, highlighted = false, action }: {
  name: string; price: string; note: string; features: string[]; current: boolean; highlighted?: boolean; action: React.ReactNode;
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
      <div className="mt-6">{action}</div>
    </section>
  );
}

export function Pricing() {
  const { userId, email, enabled, openAuth } = useAuth();
  const me = useMe();
  const plan = me.data?.plan ?? 'free';
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const returned = params.has('paid');
  const [tries, setTries] = useState(0);

  // 결제를 마치고 돌아오면, 그로블이 서버에 결제 결과를 알려 줄 때까지 잠깐 기다리며 다시 확인한다.
  useEffect(() => {
    if (!returned || !userId || plan === 'paid' || tries >= MAX_TRIES) return;
    const timer = setTimeout(async () => {
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      setTries(tries + 1);
    }, RETRY_MS);
    return () => clearTimeout(timer);
  }, [returned, userId, plan, tries, queryClient]);
  useEffect(() => {
    if (returned && plan === 'paid') queryClient.invalidateQueries({ queryKey: ['report'] });
  }, [returned, plan, queryClient]);

  const buy = plan === 'paid' ? <button className="btn-primary w-full" disabled>이용 중</button>
    : !CHECKOUT_URL ? <button className="btn-primary w-full" disabled>결제 준비 중</button>
    : enabled && !userId ? <button className="btn-primary w-full" onClick={openAuth}>로그인하고 결제하기</button>
    : !userId ? <button className="btn-primary w-full" disabled>로그인이 필요합니다</button>
    // 누가 결제했는지 알 수 있게 계정 id를 참조값으로 붙인다. 결제 결과에 이 값이 실려 돌아온다.
    : <a className="btn-primary w-full" href={`${CHECKOUT_URL}?ref=${userId}`}>{PRICE} 결제하기</a>;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="요금" description="놓친 금액과 판정 결과는 무료로 볼 수 있습니다. 유료 플랜은 모든 공고의 판정 근거를 보여드립니다." />
      {returned && userId && (plan === 'paid' ? (
        <p className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status">
          결제해 주셔서 감사합니다. {email && <strong className="font-semibold">{email}</strong>} 계정에 유료 플랜을 적용했습니다.
        </p>
      ) : tries < MAX_TRIES ? (
        <p className="mb-4 rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-900" role="status">결제를 확인하는 중입니다…</p>
      ) : (
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
          아직 결제가 확인되지 않았습니다. 결제를 마쳤다면 잠시 뒤 <button className="font-semibold underline" onClick={() => { setParams({ paid: '1' }, { replace: true }); setTries(0); }}>다시 확인</button>해 주세요.
        </p>
      ))}
      <div className="grid gap-4 sm:grid-cols-2">
        <PlanCard name="무료" price="0원" note="가입 없이도 바로 계산" features={FREE} current={plan === 'free'}
          action={<Link to="/" className="btn-ghost w-full">무료로 시작하기</Link>} />
        <PlanCard name="유료" price={PRICE} note="한 번 결제하면 계속 이용" features={PAID} current={plan === 'paid'} highlighted action={buy} />
      </div>
      <p className="mt-3 text-xs text-muted">
        결제는 그로블에서 진행되고, 결제가 확인되면 로그인한 계정{email ? <> (<span className="font-medium text-ink">{email}</span>)</> : ''}에 바로 적용됩니다.
      </p>
      <p className="mt-6 text-xs leading-relaxed text-muted">
        자격 판정은 참고용입니다. 공고의 조건과 금액은 자동으로 추출하므로 틀릴 수 있으며, 신청 전에는 반드시 공고 원문을 확인해 주세요.
      </p>
    </div>
  );
}
