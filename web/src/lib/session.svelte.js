import { api } from './api.js';

export const session = $state({ ready: false, setup: false, authenticated: false, error: '' });

export async function refreshSession() {
  session.error = '';
  try {
    const data = await api('GET', '/api/session');
    session.setup = data.setup === true;
    session.authenticated = data.authenticated === true;
    session.ready = true;
  } catch {
    session.error = 'Die Sitzung konnte nicht geladen werden. Prüfe die Verbindung zum RepLens-Server.';
  }
}
