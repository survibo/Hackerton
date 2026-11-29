// Supabase 로그인 토큰 확인. 토큰을 Supabase에 물어 사용자 정보를 받고, 잠시 기억해 둔다.

const CACHE_MS = 5 * 60 * 1000;
const cache = new Map(); // token → { user, expiresAt }

export const supabaseConfig = () =>
  (process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY
    ? { url: process.env.SUPABASE_URL, anonKey: process.env.SUPABASE_ANON_KEY }
    : null);

/** @returns {Promise<{id: string, email: string}|null>} 유효하지 않으면 null */
export async function verifyUser(token) {
  const config = supabaseConfig();
  if (!token || !config) return null;

  const cached = cache.get(token);
  if (cached && cached.expiresAt > Date.now()) return cached.user;

  try {
    const response = await fetch(`${config.url}/auth/v1/user`, {
      headers: { apikey: config.anonKey, authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    const { id, email } = await response.json();
    const user = { id, email };
    cache.set(token, { user, expiresAt: Date.now() + CACHE_MS });
    return user;
  } catch {
    return null;
  }
}

export const bearerToken = (req) => req.headers.authorization?.match(/^Bearer (.+)$/)?.[1] ?? null;
