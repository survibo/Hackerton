// 페이지 사이에 이어지는 상태: 로그인 토큰, 회사 정보, 플랜 미리보기. 서버 호출도 여기로 모은다.
// 로그인(auth.js)과는 document 이벤트로만 연결한다: 받음 'auth:changed' {detail: {token, email}}

const PROFILE_KEY = 'mg.profile';
const PAID_KEY = 'mg.paid';
const MEMBER_KEY = 'mg.member';
const DEFAULT_WINDOW_DAYS = 365;

// 저장소를 못 쓰는 환경(사생활 보호 모드 등)에서도 화면은 기본값으로 동작해야 한다.
function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장 없이 진행 */ }
}

let token = null;
let authState = null; // 마지막으로 받은 로그인 상태. 아직 확인 전이면 null
const authListeners = [];
document.addEventListener('auth:changed', (event) => {
  token = event.detail.token;
  authState = event.detail;
  // 회원 전용/비회원 전용 화면을 CSS로 가른다(.member-only, .guest-only). 다음 방문의 첫 그림을 위해 기억해 둔다.
  document.documentElement.toggleAttribute('data-member', Boolean(token));
  write(MEMBER_KEY, Boolean(token));
  for (const listener of authListeners) listener(event.detail);
});
/** 로그인 상태가 바뀔 때 다시 그려야 하는 페이지가 등록한다. 등록 전에 이미 확인된 상태가 있으면 바로 알려준다. */
export function onAuthChange(listener) {
  authListeners.push(listener);
  if (authState) listener(authState);
}

export const isSignedIn = () => Boolean(token);
/** 로그인이 필요한 기능을 비회원이 눌렀을 때 로그인 창을 연다. */
export const openLogin = () => document.querySelector('#auth-open')?.click();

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

// 같은 조건의 리포트는 잠깐 기억해 둔다. 페이지를 오갈 때마다 다시 받지 않아 화면이 바로 뜬다.
const REPORT_KEY = 'mg.report';
const REPORT_TTL_MS = 60_000;
const reportSlot = () => `${REPORT_KEY}.${token ? 'user' : 'guest'}`;
function recentReport(body) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(reportSlot()));
    return saved?.body === body && Date.now() - saved.at < REPORT_TTL_MS ? saved.report : null;
  } catch { return null; }
}
function rememberReport(slot, body, report) {
  try { sessionStorage.setItem(slot, JSON.stringify({ body, report, at: Date.now() })); } catch { /* 용량 초과면 기억하지 않는다 */ }
}

function forgetReports() {
  try { for (const who of ['user', 'guest']) sessionStorage.removeItem(`${REPORT_KEY}.${who}`); } catch { /* 기억해 둔 것이 없다 */ }
}

// ---------- 계정에 쌓이는 정보 (로그인 필요) ----------

export const fetchMe = async () => (await api('/api/me')).json();

/** 계정 정보를 고친다. 판정 결과가 달라지므로 기억해 둔 리포트를 버린다. */
async function put(path, body) {
  const response = await api(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error((await response.json()).error ?? '저장하지 못했습니다.');
  forgetReports();
}
export const saveFacts = (facts) => put('/api/me/facts', { facts });
/** @param status 진행 상태. null이면 담은 것을 뺀다 */
export const setTracked = (noticeId, status) => put(`/api/me/tracked/${encodeURIComponent(noticeId)}`, { status });
/** @param met 해당 여부. null이면 확인을 되돌린다 */
export const answerRequirement = (noticeId, requirement, met) => put(`/api/me/answers/${encodeURIComponent(noticeId)}`, { requirement, met });

/**
 * @param view 'summary'면 공고 목록 없이 숫자만 받는다 (첫 화면용, 응답이 훨씬 작다).
 * @returns {{report, profile}} 실패하면 Error (message는 화면에 보여줄 문구)
 */
export async function fetchReport({ view = 'full' } = {}) {
  const profile = await loadProfile();
  const body = JSON.stringify({ ...profile, plan: isPaid() ? 'paid' : 'free', view });
  const slot = reportSlot(); // 응답을 기다리는 사이 로그인 상태가 바뀌어도, 요청을 보낸 쪽 자리에 기억한다
  const cached = recentReport(body);
  if (cached) return { report: cached, profile };
  let response;
  try {
    response = await api('/api/report', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
  } catch {
    throw new Error('서버에 연결하지 못했습니다.');
  }
  if (!response.ok) throw new Error((await response.json()).error ?? '조회에 실패했습니다.');
  const report = await response.json();
  rememberReport(slot, body, report);
  return { report, profile };
}
