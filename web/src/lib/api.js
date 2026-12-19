import { session } from './session.svelte.js';
import { t, hasText } from '../../../shared/i18n.js';

export class ApiError extends Error {
  constructor(status, error, headers) {
    super(error ?? `http-${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.error = error;
    this.headers = headers;
  }
}

// Text for a failed call. keys maps error codes to screen-specific catalog keys; other codes use
// errors.<code> (the server answers 403 { error: 'origin' } when the Origin does not match its
// address), and anything unknown the fallback key.
export function errorText(error, keys = {}, fallback = 'errors.unknown') {
  const code = error instanceof ApiError ? error.error : typeof error === 'string' ? error : null;
  if (code && keys[code]) return t(keys[code]);
  if (code && hasText('errors.' + code)) return t('errors.' + code);
  return t(fallback);
}

// Every non-GET call sends a JSON body (the server rejects anything else).
export async function api(method, path, body) {
  const init = { method, credentials: 'same-origin', headers: {} };
  if (path === '/api/session' || path === '/api/logout') init.signal = AbortSignal.timeout(10000);
  if (method !== 'GET') {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body ?? {});
  }
  let response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError(0, 'network', new Headers());
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    // empty or non-JSON body
  }
  if (!response.ok) {
    // Only the server's own "no session" answer ends the session; a relayed openGym 401 does not.
    if (response.status === 401 && data?.error === 'unauthenticated') session.authenticated = false;
    throw new ApiError(response.status, data?.error ?? null, response.headers);
  }
  return data;
}
