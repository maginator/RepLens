<script>
  import { api, ApiError } from '../../lib/api.js';

  const MESSAGES = {
    'wrong-password': 'Das aktuelle Passwort stimmt nicht.',
    'weak-password': 'Das neue Passwort braucht mindestens 10 Zeichen.',
    'too-many-attempts': 'Zu viele Versuche. Bitte eine Minute warten.',
  };

  let current = $state('');
  let next = $state('');
  let message = $state('');
  let failed = $state(false);
  let busy = $state(false);

  async function change(event) {
    event.preventDefault();
    busy = true;
    try {
      await api('POST', '/api/password', { current, next });
      current = '';
      next = '';
      failed = false;
      message = 'Passwort geändert. Andere Geräte wurden abgemeldet.';
    } catch (e) {
      failed = true;
      message = (e instanceof ApiError && MESSAGES[e.error]) || 'Das Passwort konnte nicht geändert werden.';
    } finally {
      busy = false;
    }
  }
</script>

<section>
  <h2>Konto</h2>
  <form onsubmit={change}>
    <label>Aktuelles Passwort<input type="password" bind:value={current} autocomplete="current-password" required /></label>
    <label>
      Neues Passwort (mindestens 10 Zeichen)
      <input type="password" bind:value={next} autocomplete="new-password" minlength="10" required />
    </label>
    <div class="actions"><button class="primary" disabled={busy}>Passwort ändern</button></div>
    {#if message}<p role={failed ? 'alert' : 'status'}>{message}</p>{/if}
  </form>

  <h3>Über RepLens</h3>
  <p class="small">
    Version {__REPLENS_VERSION__} ·
    <a href="https://github.com/maginator/RepLens" target="_blank" rel="noopener">Quellcode</a>
    (AGPL-3.0)
  </p>
</section>

<style>
  form {
    display: grid;
    gap: 14px;
    max-width: 420px;
  }
</style>
