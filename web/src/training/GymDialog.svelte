<script>
  import { untrack } from 'svelte';
  import { api, ApiError } from '../lib/api.js';
  import { t } from '../../../shared/i18n.js';
  import { resolveRoutine } from '../../../shared/preferences.js';
  import { initialPlan, scheduled } from '../../../shared/plans.js';
  import { routineSummary } from '../../../shared/planstate.js';

  // plan: the PlanState of the training screen; fetched routines go to plan.imported.
  // onApply(routine) gets the chosen routine, or undefined for the default plan.
  let { open = $bindable(false), plan, onApply } = $props();

  const ERRORS = [400, 401, 403, 404, 413, 429];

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
    if (!(error instanceof ApiError) || error.status === 0) return t('errors.network');
    if (error.status === 409 && error.error === 'not-configured') return t('gym.notConfigured');
    if (error.status === 409 && error.error === 'secret-unreadable') return t('gym.unreadable');
    return t(ERRORS.includes(error.status) ? 'gym.status.' + error.status : 'gym.unreachable');
  }

  async function fetchRoutines() {
    fetching = true;
    status = t('gym.loading');
    try {
      const data = await api('GET', '/api/opengym/plans');
      plan.imported = data;
      const today = scheduled(data);
      routines = data.routines.map((r, i) => ({ value: String(i), label: r.id === today ? t('gym.today', { name: r.name }) : r.name }));
      selected = data.routines.length ? String(Math.max(0, data.routines.findIndex((r) => r.id === today))) : '';
      status = data.routines.length
        ? t('gym.loaded', { count: data.routines.length }) + (today === 'rest' ? ' ' + t('gym.rest') : '')
        : t('gym.none');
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
    <h2 id="gymTitle">{t('gym.title')}</h2>
    <button id="gymClose" aria-label={t('common.close')} onclick={() => (open = false)}>×</button>
  </div>
  <p>{t('gym.tokenHelp')}</p>
  <p class="small" id="gymSettings">
    {t('gym.settingsBefore')}<a href="#/einstellungen/opengym">{t('app.settings')}</a>{t('gym.settingsAfter')}
  </p>
  <p class="small">{t('gym.sendHint')}</p>
  <button id="gymFetch" disabled={fetching} onclick={fetchRoutines}>{t('gym.fetch')}</button>
  <p id="gymStatus" role="status">{status}</p>
  <label
    >{t('gym.plan')}<select id="gymRoutine" bind:value={selected} disabled={fetching}>
      <option value="">{t('gym.defaultPlan', { name: t('plan.defaultTitle') })}</option>
      {#each routines as routine (routine.value)}
        <option value={routine.value}>{routine.label}</option>
      {/each}
    </select></label
  >
  <p id="gymSummary" class="small">{previewed ? preview.summary : ''}</p>
  <p class="small" id="mapHint" hidden={!preview.mapHint}>
    {t('gym.mapHint')}
  </p>
  <button id="gymApply" class="primary" disabled={fetching || preview.empty} onclick={apply}>{t('gym.apply')}</button>
</dialog>
