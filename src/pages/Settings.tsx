// 설정: 계정, 내 조건(회사 정보와 추가 조건), 이메일 알림(유료 플랜), 푸시 알림.
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Copy, ExternalLink } from 'lucide-react';
import { FACTS_HINT, FactsEditor, ProfileFields } from '../components/Conditions.js';
import { PageHeader } from '../components/ui.js';
import { useAuth } from '../lib/auth.js';
import { useMe, usePushTest, useUpdateMe } from '../lib/queries.js';
import { useSettings } from '../lib/settings.js';
import { showToast } from '../lib/toast.js';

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

function Switch({ label, on, disabled, onChange }: { label: string; on: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={`relative h-8 w-13 shrink-0 rounded-full transition-colors ${on ? 'bg-brand-600' : 'bg-line'}`}>
      <span className={`absolute top-1 size-6 rounded-full bg-white shadow-card transition-all ${on ? 'left-6' : 'left-1'}`} />
    </button>
  );
}

const PUSH_STEPS = ['휴대폰에 ntfy 앱을 설치합니다 (Android · iOS 무료).', '앱에서 ‘주제 구독하기’를 누르고 아래 주소의 마지막 부분(주제 이름)을 붙여 넣습니다. Android는 ‘앱에서 바로 구독’을 누르면 됩니다.', '‘테스트 알림 보내기’로 알림이 오는지 확인합니다.'];

/** 푸시 알림(ntfy). 켜면 이 계정만의 구독 주소가 생긴다. */
function PushSetting({ pushUrl }: { pushUrl: string | null }) {
  const update = useUpdateMe();
  const test = usePushTest();
  const topic = pushUrl?.split('/').pop() ?? '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(topic);
      showToast('주제 이름을 복사했습니다');
    } catch {
      showToast('복사하지 못했습니다. 직접 선택해 복사해 주세요.');
    }
  };
  const fail = (error: unknown) => showToast(error instanceof Error ? error.message : '문제가 생겼습니다.');

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-[17px] font-bold">푸시 알림</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">같은 알림을 휴대폰 푸시로도 받습니다. 무료 앱 ntfy를 씁니다.</p>
        </div>
        <Switch label="푸시 알림" on={Boolean(pushUrl)} disabled={update.isPending} onChange={(push) => update.mutate({ push }, { onError: fail })} />
      </div>

      {pushUrl && (
        <div className="mt-5 border-t border-line pt-5">
          <ol className="space-y-2.5">
            {PUSH_STEPS.map((step, index) => (
              <li key={step} className="flex gap-3 text-sm leading-relaxed text-body">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">{index + 1}</span>
                {step}
              </li>
            ))}
          </ol>
          <p className="mt-4 select-all break-all rounded-xl bg-fill px-4 py-3 font-mono text-[13px] text-body">{pushUrl}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a className="btn-ghost btn-sm" href={pushUrl.replace(/^https:\/\//, 'ntfy://')}>앱에서 바로 구독</a>
            <button className="btn-ghost btn-sm" onClick={copy}><Copy className="size-4" /> 주제 이름 복사</button>
            <a className="btn-ghost btn-sm" href={pushUrl} target="_blank" rel="noreferrer">브라우저에서 열기 <ExternalLink className="size-3.5" /></a>
            <button className="btn-primary btn-sm" disabled={test.isPending}
              onClick={() => test.mutate(undefined, { onSuccess: () => showToast('테스트 알림을 보냈습니다'), onError: fail })}>
              {test.isPending ? '보내는 중…' : '테스트 알림 보내기'}
            </button>
          </div>
          <p className="mt-4 text-[13px] leading-relaxed text-faint">
            이 주소를 아는 사람은 누구나 같은 알림을 받을 수 있으니 공유하지 마세요. 껐다 켜면 새 주소가 만들어지고 예전 구독은 끊깁니다.
          </p>
        </div>
      )}
    </section>
  );
}

function NotifySwitch({ email, notifyEmail, paid }: { email: string | null; notifyEmail: boolean; paid: boolean }) {
  const update = useUpdateMe();
  return (
    <section className="card flex items-center justify-between gap-4 p-5 sm:p-6">
      <div>
        <h2 className="text-[17px] font-bold">이메일 알림 {!paid && <span className="ml-1 rounded-md bg-brand-50 px-2 py-1 align-middle text-xs font-semibold leading-none text-brand-700">유료</span>}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          자격이 되는 새 공고와, 저장한 공고의 마감 7일 전·1일 전에 {email ?? '가입한 이메일'}로 알려드립니다.
          {!paid && <> 유료 플랜에서 쓸 수 있습니다. <Link to="/pricing" className="link">유료 플랜 보기</Link></>}
        </p>
      </div>
      <Switch label="이메일 알림" on={paid && notifyEmail} disabled={!paid || update.isPending}
        onChange={(on) => update.mutate({ notifyEmail: on }, { onError: (error) => showToast(error instanceof Error ? error.message : '문제가 생겼습니다.') })} />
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
      {me.data && <NotifySwitch email={me.data.email} notifyEmail={me.data.notifyEmail} paid={me.data.plan === 'paid'} />}
      {me.data && <PushSetting pushUrl={me.data.pushUrl} />}
    </div>
  );
}
