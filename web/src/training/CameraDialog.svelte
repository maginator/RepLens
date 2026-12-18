<script>
  import { untrack } from 'svelte';
  import { api, ApiError } from '../lib/api.js';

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
      status = 'Gespeicherte Kameras konnten nicht geladen werden.';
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
      status = 'Bitte eine gespeicherte Kamera wählen.';
      return;
    }
    if (fingerprint) {
      busy = true;
      try {
        await api('POST', '/api/cameras/' + encodeURIComponent(camera.id) + '/trust', { fingerprint });
      } catch (error) {
        const changed = error instanceof ApiError && error.status === 409 && error.headers.get('X-Certificate-SHA256');
        if (changed) fingerprint = changed;
        status = changed
          ? 'Das Zertifikat hat sich gerade geändert. Vergleiche den neuen Fingerabdruck.'
          : error instanceof ApiError && error.status === 525
            ? 'Die verschlüsselte Verbindung ist fehlgeschlagen. Prüfe Kamera, Port und Zertifikat.'
            : 'Das Zertifikat konnte nicht gespeichert werden.';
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
    <h2 id="pairTitle">IP-Kamera verbinden</h2>
    <button id="pairClose" aria-label="Schließen" bind:this={closeButton} onclick={() => (open = false)}>×</button>
  </div>
  <p>Wähle eine gespeicherte Netzwerkkamera. RepLens erkennt RTSP und RTSPS automatisch.</p>
  <label for="pairCamera">Kamera</label>
  <div class="linkBox">
    <select id="pairCamera" bind:this={picker} value={selected} onchange={pick} disabled={busy || !cameras.length}>
      {#each cameras as camera (camera.id)}
        <option value={camera.id}>{camera.name}</option>
      {/each}
    </select>
    <a id="pairManage" href="#/einstellungen/kameras">Verwalten</a>
  </div>
  {#if loaded && !cameras.length}
    <p class="small" id="pairEmpty">Noch keine Kamera gespeichert. Lege sie unter „Verwalten“ an.</p>
  {/if}
  <p id="pairStatus" role="alert" hidden={!status}>{status}</p>
  <p class="small">Nutze unverschlüsseltes RTSP nur in einem vertrauenswürdigen Netz.</p>
  <section id="trustCert" hidden={!fingerprint}>
    <strong>Selbst signiertes Zertifikat</strong>
    <p>
      Vergleiche den SHA-256-Fingerabdruck mit dem Zertifikat deiner Kamera oder deines
      Videorecorders. Bestätige nur bei Übereinstimmung.
    </p>
    <code id="fingerprint">{fingerprint}</code>
  </section>
  <button id="pairGo" class="primary" disabled={busy} onclick={go}>{fingerprint ? 'Vertrauen und verbinden' : 'Stream verbinden'}</button>
  <p class="small">
    <strong>Hochkant filmen</strong> · Stelle die Kamera seitlich auf und wähle unter
    „Bildformat“ die passende 90°-Drehung. So bleibt das ganze Bild erhalten.
  </p>
</dialog>
