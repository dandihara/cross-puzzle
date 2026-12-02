export class ApiError extends Error {
  constructor(public status: number, message: string, public retryAfter = 0) { super(message); }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`/api${path}`, {
      method, credentials: 'same-origin', signal: controller.signal,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const raw = await response.text();
    let data;
    try { data = raw ? JSON.parse(raw) : null; }
    catch { throw new ApiError(response.status, '서버 응답을 확인하지 못했어요. 잠시 후 다시 연결해 주세요.'); }
    if (!response.ok) {
      const seconds = Number(response.headers.get('Retry-After'));
      throw new ApiError(response.status,
        typeof data?.detail === 'string' ? data.detail : '입력 내용을 확인해 주세요.',
        Number.isFinite(seconds) ? Math.max(0, seconds) : 0);
    }
    return data as T;
  } finally { window.clearTimeout(timeout); }
}

export function readCache<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null; } catch { return null; }
}

export function writeCache(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* Play continues when browser storage is disabled/full. */ }
}
