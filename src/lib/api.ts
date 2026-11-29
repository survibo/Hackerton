import { supabase } from './supabase.js';

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/** /api 호출. 로그인했으면 토큰을 붙이고, 오류 응답은 ApiError로 던진다. */
export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError('서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.', 0);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const fallback = response.status >= 500 ? '서버에 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.' : '요청을 처리하지 못했습니다.';
    throw new ApiError(data?.error ?? fallback, response.status);
  }
  return data as T;
}
