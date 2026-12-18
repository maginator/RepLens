<script>
  import { api, ApiError } from '../../lib/api.js';

  const FRAMES = [
    ['original', 'Original'],
    ['portrait', '9:16 · Zuschnitt'],
    ['left', 'Nach links gedreht'],
    ['right', 'Nach rechts gedreht'],
  ];
  const MESSAGES = {
    'invalid-link':
      'Der Link ist ungültig. Erlaubt sind rtsp:// und rtsps:// mit einer Adresse aus dem eigenen Netz (10.x, 172.16–31.x, 192.168.x).',
    invalid: 'Die Eingabe ist ungültig.',
    'secret-unreadable': 'Der gespeicherte Link ist nicht lesbar. Bitte den Link neu eintragen.',
  };

  let cameras = $state([]);
  let newName = $state('');
  let newLink = $state('');
  let newFrame = $state('original');
  let error = $state('');
  // Per camera: the revealed link and the name being edited.
  let links = $state({});
  let names = $state({});

  const describe = (e) => (e instanceof ApiError && MESSAGES[e.error]) || 'Das hat nicht geklappt.';

  async function load() {
    try {
      cameras = await api('GET', '/api/cameras');
      // Keep a name the user is still typing.
      names = Object.fromEntries(cameras.map((c) => [c.id, names[c.id] ?? c.name]));
    } catch {
      // shown again on the next change
    }
  }

  async function attempt(action, reload = true) {
    error = '';
    try {
      await action();
      if (reload) await load();
    } catch (e) {
      error = describe(e);
    }
  }

  $effect(() => {
    load();
  });

  const add = (event) => {
    event.preventDefault();
    return attempt(async () => {
      await api('POST', '/api/cameras', { name: newName, link: newLink, frame: newFrame });
      newName = '';
      newLink = '';
      newFrame = 'original';
    });
  };
  const rename = (camera) => attempt(() => api('PATCH', `/api/cameras/${camera.id}`, { name: names[camera.id] }));
  const setFrame = (camera, frame) => attempt(() => api('PATCH', `/api/cameras/${camera.id}`, { frame }));
  const remove = (camera) => attempt(() => api('DELETE', `/api/cameras/${camera.id}`));
  const resetTrust = (camera) => attempt(() => api('DELETE', `/api/cameras/${camera.id}/trust`));
  const toggleLink = (camera) =>
    attempt(async () => {
      if (links[camera.id] !== undefined) {
        delete links[camera.id];
        return;
      }
      links[camera.id] = (await api('GET', `/api/cameras/${camera.id}/link`)).link;
    }, false);
</script>

<section>
  <h2>Kameras</h2>
  <p>Speichere hier deine IP-Kameras für das Training. Eine Webcam kannst du direkt im Training starten.</p>
  {#if cameras.length === 0}
    <p class="small">Noch keine Kamera gespeichert.</p>
  {/if}
  {#if cameras.length}
  <ul>
    {#each cameras as camera (camera.id)}
      <li>
        <div class="row">
          <label>
            Name
            <input bind:value={names[camera.id]} maxlength="80" />
          </label>
          <button type="button" onclick={() => rename(camera)}>Umbenennen</button>
          <label>
            Bildausschnitt
            <select value={camera.frame} onchange={(e) => setFrame(camera, e.currentTarget.value)}>
              {#each FRAMES as [value, label]}<option {value}>{label}</option>{/each}
            </select>
          </label>
        </div>
        <div class="row">
          <span class="small">Link</span>
          <code>{links[camera.id] ?? '••••••••'}</code>
          <button type="button" onclick={() => toggleLink(camera)}>{links[camera.id] === undefined ? 'Anzeigen' : 'Verbergen'}</button>
          {#if camera.secure}
            <span class="small">{camera.trusted ? 'Zertifikat vertraut' : 'Zertifikat noch nicht bestätigt'}</span>
            <button type="button" onclick={() => resetTrust(camera)}>Zertifikat zurücksetzen</button>
          {/if}
          <button type="button" onclick={() => remove(camera)}>Entfernen</button>
        </div>
      </li>
    {/each}
  </ul>
  {/if}

  <h3>Kamera hinzufügen</h3>
  <form onsubmit={add}>
    <label>Name<input bind:value={newName} maxlength="80" required /></label>
    <label>
      Link
      <input bind:value={newLink} placeholder="rtsp://benutzer:passwort@192.168.1.10:554/stream" autocomplete="off" required />
    </label>
    <label>
      Bildausschnitt
      <select bind:value={newFrame}>
        {#each FRAMES as [value, label]}<option {value}>{label}</option>{/each}
      </select>
    </label>
    <div class="actions"><button class="primary">Hinzufügen</button></div>
  </form>
  {#if error}<p role="alert">{error}</p>{/if}
</section>

<style>
  ul {
    list-style: none;
    grid-template-columns: minmax(0, 1fr);
    padding: 0;
    display: grid;
    gap: 14px;
  }
  li {
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 12px;
    display: grid;
    gap: 10px;
  }
  .row {
    justify-content: flex-start;
    align-items: flex-end;
  }
  code {
    overflow-wrap: anywhere;
    min-width: 0;
  }
  form {
    display: grid;
    gap: 14px;
  }
</style>
