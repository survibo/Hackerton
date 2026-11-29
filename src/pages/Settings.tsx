// 설정: 계정, 내 조건(회사 정보와 추가 조건), 이메일 알림.
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { FACTS_HINT, FactsEditor, ProfileFields } from '../components/Conditions.js';
import { PageHeader } from '../components/ui.js';
import { useAuth } from '../lib/auth.js';
import { useMe, useUpdateMe } from '../lib/queries.js';
import { useSettings } from '../lib/settings.js';

function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="text-[17px] font-bold">{title}</h2>
      {description && <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Account() {
  const { enabled, email, openAuth, signOut } = useAuth();
  const plan = useMe().data?.plan;

  if (!email) {
    return (
      <section className="card flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="text-[17px] font-bold">로그인하지 않았습니다</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">내 조건은 지금 이 브라우저에만 저장됩니다. 로그인하면 계정에 보관하고 새 공고 알림을 받습니다.</p>
        </div>
        {enabled && <button className="btn-primary" onClick={openAuth}>로그인 / 회원가입</button>}
      </section>
    );
  }
  return (
    <section className="card flex flex-wrap items-center gap-4 p-5 sm:p-6">
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand-100 text-lg font-bold uppercase text-brand-700">{email[0]}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold">{email}</p>
        <p className="mt-0.5 text-sm text-muted">
          {plan === 'paid' ? '유료 플랜 이용 중' : <>무료 플랜 · <Link to="/pricing" className="link">유료 플랜 보기</Link></>}
        </p>
      </div>
      <button className="btn-ghost btn-sm" onClick={signOut}>로그아웃</button>
    </section>
  );
}

function NotifySwitch({ email, notifyEmail }: { email: string | null; notifyEmail: boolean }) {
  const update = useUpdateMe();
  return (
    <section className="card flex items-center justify-between gap-4 p-5 sm:p-6">
      <div>
        <h2 className="text-[17px] font-bold">이메일 알림</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">자격이 되는 새 공고와, 저장한 공고의 마감 7일 전·1일 전에 {email ?? '가입한 이메일'}로 알려드립니다.</p>
      </div>
      <button role="switch" aria-checked={notifyEmail} aria-label="이메일 알림" disabled={update.isPending}
        onClick={() => update.mutate({ notifyEmail: !notifyEmail })}
        className={`relative h-8 w-13 shrink-0 rounded-full transition-colors ${notifyEmail ? 'bg-brand-600' : 'bg-line'}`}>
        <span className={`absolute top-1 size-6 rounded-full bg-white shadow-card transition-all ${notifyEmail ? 'left-6' : 'left-1'}`} />
      </button>
    </section>
  );
}

export function Settings() {
  const { profile, setProfile, facts, setFacts } = useSettings();
  const me = useMe();

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="설정" />
      <Account />
      <Section title="회사 정보" description="자격 판정의 기준입니다. 바꾸면 바로 다시 판정합니다.">
        <ProfileFields profile={profile} onChange={setProfile} />
      </Section>
      <Section title="추가 조건" description={FACTS_HINT}>
        <FactsEditor facts={facts} onChange={setFacts} />
      </Section>
      {me.data && <NotifySwitch email={me.data.email} notifyEmail={me.data.notifyEmail} />}
    </div>
  );
}
