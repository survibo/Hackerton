// 페이지 사이에 이어지는 상태: 로그인 토큰, 회사 정보, 플랜 미리보기. 서버 호출도 여기로 모은다.
// 로그인(auth.js)과는 document 이벤트로만 연결한다: 받음 'auth:changed' {detail: {token, email}}

const PROFILE_KEY = 'mg.profile';
const PAID_KEY = 'mg.paid';
const DEFAULT_WINDOW_DAYS = 365;

// 저장소를 못 쓰는 환경(사생활 보호 모드 등)에서도 화면은 기본값으로 동작해야 한다.
function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장 없이 진행 */ }
}

let token = null;
const authListeners = [];
document.addEventListener('auth:changed', (event) => {
  token = event.detail.token;
  for (const listener of authListeners) listener(event.detail);
});
/** 로그인 상태가 바뀔 때 다시 그려야 하는 페이지가 등록한다. */
export const onAuthChange = (listener) => authListeners.push(listener);

/** 로그인했으면 토큰을 붙여 보낸다. 서버는 토큰으로 구독자를 구분한다. */
export function api(path, options = {}) {
  const headers = { ...options.headers, ...(token ? { authorization: `Bearer ${token}` } : {}) };
  return fetch(path, { ...options, headers });
}

let metaPromise;
export const fetchMeta = () => (metaPromise ??= fetch('/api/meta').then((response) => response.json()));

export async function loadProfile() {
  return read(PROFILE_KEY) ?? { ...(await fetchMeta()).defaultProfile, windowDays: DEFAULT_WINDOW_DAYS };
}
/** 회사 정보를 직접 넣은 적이 있는지. 없으면 화면은 예시 회사로 그려진다. */
export const hasSavedProfile = () => read(PROFILE_KEY) !== null;
export const saveProfile = (profile) => write(PROFILE_KEY, profile);

export const isPaid = () => read(PAID_KEY) === true;
export const setPaid = (value) => write(PAID_KEY, Boolean(value));

/**
 * @param view 'summary'면 공고 목록 없이 숫자만 받는다 (첫 화면용, 응답이 훨씬 작다).
 * @returns {{report, profile}} 실패하면 Error (message는 화면에 보여줄 문구)
 */
export async function fetchReport({ view = 'full' } = {}) {
  const profile = await loadProfile();
  let response;
  try {
    response = await api('/api/report', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...profile, plan: isPaid() ? 'paid' : 'free', view }),
    });
  } catch {
    throw new Error('서버에 연결하지 못했습니다.');
  }
  if (!response.ok) throw new Error((await response.json()).error ?? '조회에 실패했습니다.');
  return { report: await response.json(), profile };
}
