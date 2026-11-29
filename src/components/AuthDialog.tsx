import { useState, type FormEvent } from 'react';
import { useAuth } from '../lib/auth.js';
import { supabase } from '../lib/supabase.js';
import { Modal, Segmented } from './ui.js';

type Mode = 'signIn' | 'signUp';
const MODES: { value: Mode; label: string }[] = [
  { value: 'signIn', label: '로그인' },
  { value: 'signUp', label: '회원가입' },
];
const SUBMIT: Record<Mode, string> = { signIn: '로그인', signUp: '가입하고 시작하기' };

const MESSAGES: Record<string, string> = {
  'Invalid login credentials': '이메일 또는 비밀번호가 맞지 않습니다.',
  'User already registered': '이미 가입한 이메일입니다. 로그인해 주세요.',
  'Email not confirmed': '메일함에서 가입 확인 링크를 눌러 주세요.',
};

export function AuthDialog() {
  const { dialogOpen, closeAuth } = useAuth();
  const [mode, setMode] = useState<Mode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!dialogOpen || !supabase) return null;
  const client = supabase;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    const { data, error: failure } = mode === 'signIn'
      ? await client.auth.signInWithPassword({ email, password })
      : await client.auth.signUp({ email, password });
    setBusy(false);
    if (failure) return setError(MESSAGES[failure.message] ?? failure.message);
    if (!data.session) return setNotice('가입 확인 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인해 주세요.');
    setPassword('');
    closeAuth();
  }

  return (
    <Modal title={mode === 'signIn' ? '로그인' : '회원가입'} onClose={closeAuth}>
      <p className="mb-5 text-sm leading-relaxed text-muted">내 조건과 저장한 공고를 계정에 보관하고, 자격이 되는 새 공고를 알림으로 받습니다.</p>
      <Segmented label="로그인 또는 회원가입" full options={MODES} value={mode}
        onChange={(next) => { setMode(next); setError(null); setNotice(null); }} />
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div>
          <label className="label" htmlFor="auth-email">이메일</label>
          <input id="auth-email" className="field" type="email" autoComplete="email" required autoFocus value={email} onChange={(event) => setEmail(event.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="auth-password">비밀번호{mode === 'signUp' && ' (6자 이상)'}</label>
          <input id="auth-password" className="field" type="password" required minLength={6}
            autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
            value={password} onChange={(event) => setPassword(event.target.value)} />
        </div>
        {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</p>}
        {notice && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{notice}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? '처리 중…' : SUBMIT[mode]}</button>
      </form>
    </Modal>
  );
}
