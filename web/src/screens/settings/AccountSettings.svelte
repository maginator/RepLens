<script>
  import { api, ApiError } from '../../lib/api.js';

  import { accountHeight, saveHeight } from '../../../../shared/preferences.js';

  let height = $state(accountHeight());
  let saving = $state(false);
  let result = $state('');
  let stored = $state(false);

  async function save(event) {
    event.preventDefault();
    saving = true;
    const value = height ?? null;
    stored = await saveHeight(value);
    result = stored
      ? value === null ? 'Körpergröße entfernt.' : 'Körpergröße gespeichert.'
      : 'Speichern fehlgeschlagen. Die Änderung gilt nur in diesem Tab.';
    saving = false;
  }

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
  <p>Die Körpergröße hilft RepLens, den Bewegungsweg in Zentimetern zu schätzen. Zum Zählen der Wiederholungen ist sie optional.</p>
  <form onsubmit={save}>
    <div class="heightRow">
      <label>Körpergröße (cm)
        <input id="height" type="number" min="90" max="240" step="1" inputmode="numeric" placeholder="Optional"
          disabled={saving} bind:value={height} oninput={() => result = ''} />
      </label>
      <button class="primary" disabled={saving}>Größe speichern</button>
    </div>
    {#if result}<p role={stored ? 'status' : 'alert'}>{result}</p>{/if}
  </form>
  <h3>Passwort ändern</h3>
  <form onsubmit={change}>
    <label>Aktuelles Passwort<input type="password" bind:value={current} autocomplete="current-password" required /></label>
    <label>
      Neues Passwort (mindestens 10 Zeichen)
      <input type="password" bind:value={next} autocomplete="new-password" minlength="10" required />
    </label>
    <div class="actions"><button class="primary" disabled={busy}>Passwort ändern</button></div>
    {#if message}<p role={failed ? 'alert' : 'status'}>{message}</p>{/if}
  </form>

</section>

<style>
  .heightRow { display: flex; flex-wrap: wrap; align-items: end; gap: 12px; }
  #height { width: 100%; }
  .heightRow label { flex: 1 1 140px; }
</style>
