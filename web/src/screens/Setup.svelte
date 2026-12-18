<script>
  import { api, ApiError, ORIGIN_MESSAGE } from '../lib/api.js';
  import { refreshSession } from '../lib/session.svelte.js';
  import { navigate } from '../lib/router.svelte.js';

  let code = $state('');
  let password = $state('');
  let error = $state('');
  let busy = $state(false);

  const MESSAGES = {
    'invalid-code': 'Der Einrichtungscode stimmt nicht.',
    'weak-password': 'Das Passwort braucht mindestens 10 Zeichen.',
    'too-many-attempts': 'Zu viele Versuche. Bitte eine Minute warten.',
    'already-set-up': 'RepLens ist bereits eingerichtet.',
    origin: ORIGIN_MESSAGE,
  };

  async function submit(event) {
    event.preventDefault();
    busy = true;
    error = '';
    try {
      await api('POST', '/api/setup', { code, password });
      password = '';
      await refreshSession();
      navigate('training');
    } catch (e) {
      error = (e instanceof ApiError && MESSAGES[e.error]) || 'Einrichten ist fehlgeschlagen.';
    } finally {
      busy = false;
    }
  }
</script>

<section>
  <h1>Einrichten</h1>
  <p class="small">
    Den Einrichtungscode findest du im Log des Servers oder in <code>REPLENS_SETUP_CODE</code>.
  </p>
  <form onsubmit={submit}>
    <label>Einrichtungscode<input bind:value={code} autocomplete="off" autocapitalize="characters" required /></label>
    <label>
      Passwort (mindestens 10 Zeichen)
      <input type="password" bind:value={password} autocomplete="new-password" minlength="10" required />
    </label>
    <button class="primary" disabled={busy}>Einrichten</button>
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
