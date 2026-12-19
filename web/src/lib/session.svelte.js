import { api } from './api.js';
import { t } from '../../../shared/i18n.js';

export const session = $state({ ready: false, setup: false, authenticated: false, error: '' });

export async function refreshSession() {
  session.error = '';
  try {
    const data = await api('GET', '/api/session');
    session.setup = data.setup === true;
    session.authenticated = data.authenticated === true;
    session.ready = true;
  } catch {
    session.error = t('app.sessionFailed');
  }
}
