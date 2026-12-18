import { api } from './api.js';

export const session = $state({ ready: false, setup: false, authenticated: false });

export async function refreshSession() {
  try {
    const data = await api('GET', '/api/session');
    session.setup = data.setup === true;
    session.authenticated = data.authenticated === true;
    session.ready = true;
  } catch {
    // Server unreachable: keep the previous state; the next call retries.
  }
}
