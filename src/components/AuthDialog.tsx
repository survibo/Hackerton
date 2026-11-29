import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../lib/auth.js';
import { supabase } from '../lib/supabase.js';

const COPY = {
  signIn: { title: '로그인', submit: '로그인', switch: '처음이신가요? 회원가입' },
  signUp: { title: '회원가입', submit: '가입하고 시작하기', switch: '이미 계정이 있나요? 로그인' },
};

const MESSAGES: Record<string, string> = {
  'Invalid login credentials': '이메일 또는 비밀번호가 맞지 않습니다.',
  'User already registered': '이미 가입한 이메일입니다. 로그인해 주세요.',
  'Email not confirmed': '메일함에서 가입 확인 링크를 눌러 주세요.',
};

export function AuthDialog() {
  const { dialogOpen, closeAuth } = useAuth();
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!dialogOpen || !supabase) return null;
  const client = supabase;
  const copy = COPY[mode];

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onMouseDown={closeAuth}>
      <div className="card w-full max-w-sm p-6 shadow-xl" role="dialog" aria-modal="true" aria-label={copy.title} onMouseDown={(event) => event.stopPropagation()}>
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-lg font-bold">{copy.title}</h2>
          <button className="rounded-md p-1 text-muted hover:bg-surface" onClick={closeAuth} aria-label="닫기"><X className="size-5" /></button>
        </div>
        <p className="mb-5 text-sm text-muted">회사 정보와 담은 공고를 저장하고, 자격이 되는 새 공고를 메일로 받습니다.</p>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="label" htmlFor="auth-email">이메일</label>
            <input id="auth-email" className="field" type="email" autoComplete="email" required autoFocus value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="auth-password">비밀번호</label>
            <input id="auth-password" className="field" type="password" required minLength={6}
              autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
              value={password} onChange={(event) => setPassword(event.target.value)} />
          </div>
          {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
          {notice && <p className="text-sm text-emerald-700" role="status">{notice}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? '처리 중…' : copy.submit}</button>
        </form>
        <button className="mt-4 w-full text-center text-sm text-brand-600 hover:underline"
          onClick={() => { setMode(mode === 'signIn' ? 'signUp' : 'signIn'); setError(null); setNotice(null); }}>
          {copy.switch}
        </button>
      </div>
    </div>
  );
}
