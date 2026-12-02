import { getCsrfToken, resetCsrfToken } from './csrf';
import { isQueueable, enqueue } from './outbox';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isCsrfError(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const msg = (body as { error?: { message?: string; code?: string } }).error?.message ?? '';
  const code = (body as { error?: { message?: string; code?: string } }).error?.code ?? '';
  return code === 'csrf_invalid' || msg === 'Invalid CSRF token';
}

/** `queueOffline: false` is for the outbox's own replay, which must not re-queue. */
export async function apiFetch(path: string, init: RequestInit = {}, queueOffline = true): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  const isMutating = MUTATING.has(method);

  const buildHeaders = async (): Promise<Record<string, string>> => ({
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> ?? {}),
    ...(isMutating ? { 'X-CSRF-Token': await getCsrfToken() } : {}),
  });

  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      credentials: 'include',
      headers: await buildHeaders(),
    });
  } catch (err) {
    // No network at all (the CSRF fetch or the POST threw): a new post or
    // comment goes to the outbox instead of failing — see outbox.ts.
    if (queueOffline && (err as Error)?.name !== 'AbortError'
      && typeof init.body === 'string' && isQueueable(method, path)) {
      return enqueue(path, init.body);
    }
    throw err;
  }

  if (isMutating && res.status === 403) {
    const body = await res.clone().json().catch(() => null);
    if (isCsrfError(body)) {
      resetCsrfToken();
      // Retry once with a fresh token
      return fetch(path, {
        ...init,
        credentials: 'include',
        headers: await buildHeaders(),
      });
    }
  }

  return res;
}

export { apiError, truncateError, ERROR_MAX_LEN } from './api-error';
