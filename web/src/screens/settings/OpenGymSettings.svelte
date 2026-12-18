<script>
  import { api, ApiError } from '../../lib/api.js';

  let configured = $state(false);
  let saved = $state({ base: '', insecure: false });
  let base = $state('');
  let token = $state('');
  let message = $state('');
  let failed = $state(false);
  let busy = $state(false);

  const insecure = $derived(/^http:/i.test(base.trim()) || (configured && saved.insecure && base === saved.base));

  const MESSAGES = {
    invalid: 'Adresse oder Schlüssel sind ungültig.',
    unauthorized: 'openGym hat den Schlüssel abgelehnt.',
    forbidden: 'Dem Schlüssel fehlen Rechte.',
    'not-found': 'openGym hat die Schnittstelle nicht gefunden.',
    'secret-unreadable': 'Der gespeicherte Schlüssel ist nicht lesbar. Bitte den Schlüssel neu eintragen.',
    'not-configured': 'openGym ist noch nicht verbunden.',
  };

  function describe(e) {
    if (e instanceof ApiError && MESSAGES[e.error]) return MESSAGES[e.error];
    return 'openGym ist nicht erreichbar oder antwortet unerwartet.';
  }

  function apply(data) {
    configured = data.configured === true;
    saved = { base: data.base ?? '', insecure: data.insecure === true };
    base = saved.base;
  }

  async function run(action, success) {
    busy = true;
    message = '';
    failed = false;
    try {
      const done = await action();
      message = success(done);
    } catch (e) {
      failed = true;
      message = describe(e);
    } finally {
      busy = false;
    }
  }

  $effect(() => {
    api('GET', '/api/opengym').then(apply, () => {});
  });

  const save = (event) => {
    event.preventDefault();
    return run(
      async () => {
        const data = await api('PUT', '/api/opengym', { base: base.trim(), token: token.trim() });
        token = '';
        apply(data);
      },
      () => 'Gespeichert.',
    );
  };
  const test = () => run(() => api('POST', '/api/opengym/test'), () => 'Verbindung erfolgreich.');
  const remove = () =>
    run(
      async () => {
        apply(await api('DELETE', '/api/opengym'));
        token = '';
      },
      () => 'Verbindung getrennt.',
    );
</script>

<section>
  <h2>openGym</h2>
  <p>{configured ? 'Zugang gespeichert. Du kannst jetzt im Trainingsplan Routinen abrufen.' : 'Verbinde deinen Server, um Routinen abzurufen und abgeschlossene Trainings zu übertragen.'}</p>
  <form onsubmit={save}>
    <label>
      Adresse des Servers
      <input bind:value={base} placeholder="https://opengym.example.org" autocomplete="off" required />
    </label>
    <label>
      Schlüssel
      <input
        type="password"
        bind:value={token}
        placeholder={configured ? 'Gespeichert. Zum Ersetzen neu eintragen.' : 'ogt_…'}
        autocomplete="off"
        required
      />
    </label>
    {#if insecure}
      <p class="small" role="note">
        Die Adresse beginnt mit http:. Der Schlüssel wird unverschlüsselt übertragen. Verwende das nur im eigenen Netz.
      </p>
    {/if}
    <div class="actions">
      <button class="primary" disabled={busy}>Speichern</button>
      {#if configured}
        <button type="button" onclick={test} disabled={busy}>Verbindung testen</button>
        <button type="button" onclick={remove} disabled={busy}>Trennen</button>
      {/if}
    </div>
    {#if message}<p role={failed ? 'alert' : 'status'}>{message}</p>{/if}
  </form>
</section>
