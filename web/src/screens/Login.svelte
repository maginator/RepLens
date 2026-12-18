<script>
  import { api, ApiError, ORIGIN_MESSAGE } from '../lib/api.js';
  import { refreshSession } from '../lib/session.svelte.js';

  let password = $state('');
  let error = $state('');
  let busy = $state(false);

  const MESSAGES = {
    'wrong-password': 'Das Passwort stimmt nicht.',
    'too-many-attempts': 'Zu viele Versuche. Bitte eine Minute warten.',
    origin: ORIGIN_MESSAGE,
  };

  async function submit(event) {
    event.preventDefault();
    busy = true;
    error = '';
    try {
      await api('POST', '/api/login', { password });
      password = '';
      await refreshSession();
    } catch (e) {
      error = (e instanceof ApiError && MESSAGES[e.error]) || 'Anmelden ist fehlgeschlagen.';
    } finally {
      busy = false;
    }
  }
</script>

<section>
  <h1>Anmelden</h1>
  <form onsubmit={submit}>
    <label>Passwort<input type="password" bind:value={password} autocomplete="current-password" required /></label>
    <button class="primary" disabled={busy}>Anmelden</button>
    {#if error}<p role="alert">{error}</p>{/if}
  </form>
</section>

<style>
  form {
    display: grid;
    gap: 14px;
    max-width: 420px;
  }
</style>
