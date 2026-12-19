<script>
  import { untrack } from 'svelte';
  import { api, ApiError } from '../lib/api.js';
  import { t } from '../../../shared/i18n.js';

  // Picks a stored IP camera. fingerprint is set when the camera's certificate needs a
  // confirmation; confirming stores it on the server. onConnect(camera) starts the stream.
  let { open = $bindable(false), fingerprint = $bindable(''), cameraId = null, onConnect } = $props();

  let dialog, picker, closeButton;
  let cameras = $state([]);
  let selected = $state('');
  let status = $state('');
  let loaded = $state(false);
  let busy = $state(false);

  $effect(() => {
    if (open && !dialog.open) {
      untrack(() => {
        status = '';
        load();
      });
      dialog.showModal();
      if (fingerprint) closeButton.focus();
    } else if (!open && dialog.open) dialog.close();
  });

  async function load() {
    loaded = false;
    try {
      cameras = await api('GET', '/api/cameras');
    } catch {
      cameras = [];
      status = t('pair.loadFailed');
    }
    loaded = true;
    if (!cameras.some((c) => c.id === selected)) selected = cameras.some((c) => c.id === cameraId) ? cameraId : (cameras[0]?.id ?? '');
    if (!fingerprint) picker?.focus();
  }

  function pick(event) {
    selected = event.currentTarget.value;
    fingerprint = '';
    status = '';
  }

  async function go() {
    const camera = cameras.find((c) => c.id === selected);
    if (!camera) {
      status = t('pair.choose');
      return;
    }
    if (fingerprint) {
      busy = true;
      try {
        await api('POST', '/api/cameras/' + encodeURIComponent(camera.id) + '/trust', { fingerprint });
      } catch (error) {
        const changed = error instanceof ApiError && error.status === 409 && error.headers.get('X-Certificate-SHA256');
        if (changed) fingerprint = changed;
        status = t(
          changed ? 'pair.changed' : error instanceof ApiError && error.status === 525 ? 'stream.tls' : 'pair.trustFailed',
        );
        return;
      } finally {
        busy = false;
      }
      fingerprint = '';
    }
    open = false;
    onConnect(camera);
  }
</script>

<dialog id="pair" aria-labelledby="pairTitle" bind:this={dialog} onclose={() => (open = false)}>
  <div class="row">
    <h2 id="pairTitle">{t('pair.title')}</h2>
    <button id="pairClose" aria-label={t('common.close')} bind:this={closeButton} onclick={() => (open = false)}>×</button>
  </div>
  <p>{t('pair.intro')}</p>
  <label for="pairCamera">{t('pair.camera')}</label>
  <div class="linkBox">
    <select id="pairCamera" bind:this={picker} value={selected} onchange={pick} disabled={busy || !cameras.length}>
      {#each cameras as camera (camera.id)}
        <option value={camera.id}>{camera.name}</option>
      {/each}
    </select>
    <a id="pairManage" href="#/einstellungen/kameras">{t('pair.manage')}</a>
  </div>
  {#if loaded && !cameras.length}
    <p class="small" id="pairEmpty">{t('pair.empty')}</p>
  {/if}
  <p id="pairStatus" role="alert" hidden={!status}>{status}</p>
  <p class="small">{t('pair.plain')}</p>
  <section id="trustCert" hidden={!fingerprint}>
    <strong>{t('pair.selfSigned')}</strong>
    <p>{t('pair.compare')}</p>
    <code id="fingerprint">{fingerprint}</code>
  </section>
  <button id="pairGo" class="primary" disabled={busy} onclick={go}>{t(fingerprint ? 'pair.trust' : 'pair.connect')}</button>
  <p class="small">
    <strong>{t('pair.portraitTitle')}</strong> · {t('pair.portrait')}
  </p>
</dialog>
