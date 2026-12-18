<script>
  import { untrack } from 'svelte';
  import { api, ApiError } from '../lib/api.js';
  import { resolveRoutine } from '../../../shared/preferences.js';
  import { initialPlan, scheduled } from '../../../shared/plans.js';
  import { routineSummary } from '../../../shared/planstate.js';

  // plan: the PlanState of the training screen; fetched routines go to plan.imported.
  // onApply(routine) gets the chosen routine, or undefined for the default plan.
  let { open = $bindable(false), plan, onApply } = $props();

  const ERRORS = {
    400: 'Prüfe die HTTPS-Adresse und das vollständige API-Token mit ogt_ am Anfang.',
    401: 'Token abgelaufen oder ungültig.',
    403: 'Das Token benötigt Leserechte für Pläne und Routinen.',
    404: 'API nicht gefunden. Prüfe Serveradresse, Version und ob API-Tokens aktiviert sind.',
    413: 'Die Antwort ist zu groß. Verwende ein Token nur für Pläne und Routinen.',
    429: 'Zu viele Anfragen. Versuche es in einer Minute erneut.',
  };

  let dialog;
  let routines = $state([]); // options after the default plan: { value, label }
  let selected = $state('');
  let status = $state('');
  let fetching = $state(false);
  let revision = $state(0); // plan.imported is not reactive; bumped after each fetch

  let previewed = $state(false); // the summary appears once the dialog was opened
  const preview = $derived.by(() => {
    revision;
    const candidate = plan.imported?.routines[selected];
    const items = candidate ? resolveRoutine(plan.imported, candidate) : initialPlan;
    return { mapHint: !!candidate, summary: routineSummary(items), empty: !items.length };
  });

  $effect(() => {
    if (open && !dialog.open) {
      untrack(() => {
        revision++; // mappings may have changed since the last preview
        previewed = true;
      });
      dialog.showModal();
    } else if (!open && dialog.open) dialog.close();
  });

  function failure(error) {
    if (!(error instanceof ApiError) || error.status === 0) return 'RepLens-Server nicht erreichbar.';
    if (error.status === 409 && error.error === 'not-configured')
      return 'openGym ist noch nicht verbunden. Trage Adresse und API-Token unter Einstellungen ein.';
    if (error.status === 409 && error.error === 'secret-unreadable')
      return 'Das API-Token für openGym kann nicht gelesen werden. Trage es unter Einstellungen neu ein.';
    return ERRORS[error.status] || 'Server nicht erreichbar. Prüfe HTTPS-Adresse und Zertifikat.';
  }

  async function fetchRoutines() {
    fetching = true;
    status = 'Routinen werden geladen …';
    try {
      const data = await api('GET', '/api/opengym/plans');
      plan.imported = data;
      const today = scheduled(data);
      routines = data.routines.map((r, i) => ({ value: String(i), label: (r.id === today ? 'Heute · ' : '') + r.name }));
      selected = data.routines.length ? String(Math.max(0, data.routines.findIndex((r) => r.id === today))) : '';
      status = data.routines.length
        ? data.routines.length + ' Routinen geladen.' + (today === 'rest' ? ' Heute ist ein Ruhetag.' : '')
        : 'Keine Routinen gefunden. Prüfe die Synchronisierung und die Leserechte.';
    } catch (error) {
      status = failure(error);
    } finally {
      fetching = false;
      revision++;
    }
  }

  function apply() {
    const routine = plan.imported?.routines[selected];
    open = false;
    onApply(routine);
  }
</script>

<dialog id="gym" aria-labelledby="gymTitle" bind:this={dialog} onclose={() => (open = false)}>
  <div class="row">
    <h2 id="gymTitle">Trainingsplan aus openGym</h2>
    <button id="gymClose" aria-label="Schließen" onclick={() => (open = false)}>×</button>
  </div>
  <p>
    Unter Einstellungen → Integrationen → API-Tokens „Pläne und Routinen“ zum Lesen freigeben.
    Zum Speichern brauchst du zusätzlich „Workouts · Direkt ändern“.
  </p>
  <p class="small" id="gymSettings">
    Serveradresse und API-Token trägst du in RepLens unter <a href="#/einstellungen">Einstellungen</a> ein.
  </p>
  <p class="small">Erst „An openGym senden“ speichert dein Training auf dem Server.</p>
  <button id="gymFetch" disabled={fetching} onclick={fetchRoutines}>Routinen abrufen</button>
  <p id="gymStatus" role="status">{status}</p>
  <label
    >Trainingsplan<select id="gymRoutine" bind:value={selected} disabled={fetching}>
      <option value="">Einfacher Start · Standard</option>
      {#each routines as routine (routine.value)}
        <option value={routine.value}>{routine.label}</option>
      {/each}
    </select></label
  >
  <p id="gymSummary" class="small">{previewed ? preview.summary : ''}</p>
  <p class="small" id="mapHint" hidden={!preview.mapHint}>
    Im Plan unter dem Kamerabild kannst du Profile auswählen und ändern. Deine Zuordnung bleibt
    auf dem RepLens-Server gespeichert.
  </p>
  <button id="gymApply" class="primary" disabled={fetching || preview.empty} onclick={apply}>Plan übernehmen</button>
</dialog>
