<script>
  import { api, errorText } from '../../lib/api.js';
  import { t } from '../../../../shared/i18n.js';

  const FRAMES = ['original', 'portrait', 'left', 'right'];
  const MESSAGES = {
    'invalid-link': 'cameras.invalidLink',
    invalid: 'cameras.invalid',
    'secret-unreadable': 'cameras.unreadable',
  };

  let cameras = $state([]);
  let newName = $state('');
  let newLink = $state('');
  let newFrame = $state('original');
  let error = $state('');
  // Per camera: the revealed link and the name being edited.
  let links = $state({});
  let names = $state({});

  const describe = (e) => errorText(e, MESSAGES, 'cameras.failed');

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
  <h2>{t('cameras.title')}</h2>
  <p>{t('cameras.intro')}</p>
  {#if cameras.length === 0}
    <p class="small">{t('cameras.none')}</p>
  {/if}
  {#if cameras.length}
  <ul>
    {#each cameras as camera (camera.id)}
      <li>
        <div class="row">
          <label>
            {t('cameras.name')}
            <input bind:value={names[camera.id]} maxlength="80" />
          </label>
          <button type="button" onclick={() => rename(camera)}>{t('cameras.rename')}</button>
          <label>
            {t('cameras.frame')}
            <select value={camera.frame} onchange={(e) => setFrame(camera, e.currentTarget.value)}>
              {#each FRAMES as value}<option {value}>{t('cameras.frames.' + value)}</option>{/each}
            </select>
          </label>
        </div>
        <div class="row">
          <span class="small">{t('cameras.link')}</span>
          <code>{links[camera.id] ?? '••••••••'}</code>
          <button type="button" onclick={() => toggleLink(camera)}>{t(links[camera.id] === undefined ? 'cameras.show' : 'cameras.hide')}</button>
          {#if camera.secure}
            <span class="small">{t(camera.trusted ? 'cameras.trusted' : 'cameras.untrusted')}</span>
            <button type="button" onclick={() => resetTrust(camera)}>{t('cameras.resetTrust')}</button>
          {/if}
          <button type="button" onclick={() => remove(camera)}>{t('cameras.remove')}</button>
        </div>
      </li>
    {/each}
  </ul>
  {/if}

  <h3>{t('cameras.addTitle')}</h3>
  <form onsubmit={add}>
    <label>{t('cameras.name')}<input bind:value={newName} maxlength="80" required /></label>
    <label>
      {t('cameras.link')}
      <input bind:value={newLink} placeholder={t('cameras.linkPlaceholder')} autocomplete="off" required />
    </label>
    <label>
      {t('cameras.frame')}
      <select bind:value={newFrame}>
        {#each FRAMES as value}<option {value}>{t('cameras.frames.' + value)}</option>{/each}
      </select>
    </label>
    <div class="actions"><button class="primary">{t('cameras.add')}</button></div>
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
