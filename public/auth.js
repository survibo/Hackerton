// 로그인 (Supabase Auth). 서버가 Supabase 설정을 내려줄 때만 켜지고, 없으면 비회원 모드로 둔다.
// app.js와는 document 이벤트로만 연결한다: 내보냄 'auth:changed' {detail: {token, email}}

const $ = (selector) => document.querySelector(selector);
const area = $('#auth-area');
const dialog = $('#auth-dialog');
const form = $('#auth-form');

const MODE = {
  signIn: { title: '로그인', submit: '로그인', switch: '처음이신가요? 회원가입' },
  signUp: { title: '회원가입', submit: '가입하고 시작하기', switch: '이미 계정이 있나요? 로그인' },
};
let mode = 'signIn';

function setMode(next) {
  mode = next;
  $('#auth-title').textContent = MODE[mode].title;
  $('#auth-submit').textContent = MODE[mode].submit;
  $('#auth-switch').textContent = MODE[mode].switch;
  $('#auth-error').textContent = '';
}

const ERROR_MESSAGES = [
  [/invalid login credentials/i, '이메일 또는 비밀번호가 맞지 않습니다.'],
  [/already registered/i, '이미 가입된 이메일입니다. 로그인해 주세요.'],
  [/email not confirmed/i, '이메일 인증이 끝나지 않았습니다. 받은편지함을 확인해 주세요.'],
  [/rate limit/i, '요청이 많습니다. 잠시 후 다시 시도해 주세요.'],
  [/at least 6/i, '비밀번호는 6자 이상이어야 합니다.'],
];
const toKorean = (message) => ERROR_MESSAGES.find(([pattern]) => pattern.test(message))?.[1] ?? message;

function renderSignedOut() {
  area.innerHTML = `<button id="auth-open" class="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold hover:bg-slate-50">로그인</button>`;
  $('#auth-open').addEventListener('click', () => { setMode('signIn'); dialog.showModal(); });
}

function renderSignedIn(supabase, email) {
  area.innerHTML = `<span class="hidden sm:inline text-slate-600 truncate max-w-[12rem]"></span>
    <button id="auth-signout" class="rounded-lg border border-slate-300 px-3 py-1.5 hover:bg-slate-50">로그아웃</button>`;
  area.querySelector('span').textContent = email;
  $('#auth-signout').addEventListener('click', () => supabase.auth.signOut());
}

async function start() {
  const { supabase: config } = await (await fetch('/api/meta')).json();
  if (!config || !window.supabase) return; // 비회원 모드

  const supabase = window.supabase.createClient(config.url, config.anonKey);
  let currentUserId; // 토큰 갱신처럼 사용자가 그대로인 변화는 app.js에 다시 알리지 않는다

  supabase.auth.onAuthStateChange((_event, session) => {
    const user = session?.user ?? null;
    if (user) renderSignedIn(supabase, user.email);
    else renderSignedOut();

    if (currentUserId === (user?.id ?? null)) return;
    currentUserId = user?.id ?? null;
    document.dispatchEvent(new CustomEvent('auth:changed', {
      detail: { token: session?.access_token ?? null, email: user?.email ?? null },
    }));
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { email, password } = Object.fromEntries(new FormData(form));
    const { data, error } = mode === 'signIn'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password });
    if (error) { $('#auth-error').textContent = toKorean(error.message); return; }
    if (!data.session) { $('#auth-error').textContent = '인증 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인해 주세요.'; return; }
    form.reset();
    dialog.close();
  });
  $('#auth-switch').addEventListener('click', () => setMode(mode === 'signIn' ? 'signUp' : 'signIn'));
  $('#auth-close').addEventListener('click', () => dialog.close());
}

start().catch((error) => console.error('로그인 기능을 시작하지 못했습니다:', error));
