import { session } from './session.svelte.js';

export class ApiError extends Error {
  constructor(status, error, headers) {
    super(error ?? `http-${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.error = error;
    this.headers = headers;
  }
}

// Every non-GET call sends a JSON body (the server rejects anything else).
export async function api(method, path, body) {
  const init = { method, credentials: 'same-origin', headers: {} };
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
    if (response.status === 401 && session.ready && path !== '/api/login') session.authenticated = false;
    throw new ApiError(response.status, data?.error ?? null, response.headers);
  }
  return data;
}
