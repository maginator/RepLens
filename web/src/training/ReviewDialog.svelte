<script module>
  import { csvRows, csvText } from '../../../shared/texts.js';

  // All recorded sets as a CSV download, for the report and the review dialog.
  export function downloadCsv(sets) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csvText(csvRows(sets))], { type: 'text/csv;charset=utf-8' }));
    a.download = 'RepLens-' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
</script>

<script>
  // Review of the recorded sets and „An openGym senden“, ported from public/review.js. As there,
  // the rows, texts and states are built when the dialog opens and change only through its own
  // controls. Edits are written into the sets at once, like the old r[key] = … .
  import { onMount, tick, untrack } from 'svelte';
  import { api, ApiError } from '../lib/api.js';
  import { readDestination } from '../lib/training.svelte.js';
  import { exercises, isTimed } from '../../../shared/exercises.js';
  import { defaultId, setName } from '../../../shared/plans.js';
  import { t, formatNumber } from '../../../shared/i18n.js';

  // sets: the recorded sets ($state array of the app). workout: { id, sent } of this training,
  // held by the app so the ID stays the same in this tab. onNew resets the training screen.
  let { open = $bindable(false), sets, workout, onNew, inSettings } = $props();

  const ERRORS = {
    400: 'review.status.400',
    401: 'review.status.401',
    403: 'review.status.403',
    404: 'review.status.404',
    409: 'review.status.409',
    412: 'review.status.412',
    413: 'review.status.413',
    422: 'review.status.422',
    429: 'review.status.429',
  };

  let dialog, rowsBox, credentials;
  let destination = $state(null);
  let changed = $derived(!!destination && destination.version !== workout.destination?.version);
  let checking = $state(true);
  let targetError = $state('');

  let rows = $state([]); // the sets when the dialog was opened
  let version = $state(0); // the row elements are built anew on each open
  let locked = $state(false); // the training was sent when the rows were built
  let sending = $state(false);
  let blocked = $state(false); // „An openGym senden“ is disabled
  let status = $state('');
  let total = $state('');
  let destinationText = $state('');

  async function checkTarget() {
    checking = true;
    targetError = '';
    try {
      destination = await readDestination();
    } catch {
      destination = null;
      targetError = t('review.checkFailed');
    } finally {
      checking = false;
      if (open) describeTarget();
    }
  }
  onMount(() => { if (!inSettings) void checkTarget(); });

  function describeTarget() {
    credentials.open = false;
    destinationText = checking ? t('review.checking') : destination ? t('review.target', { base: destination.base }) : t('review.noTarget');
  }
  function confirmTarget() {
    workout.destination = destination;
    refresh();
  }

  const checked = () => rows.filter((row) => row.include);

  function problem() {
    const list = checked();
    const units = new Set(list.map((row) => row.unit));
    return !list.length
      ? t('review.pickOne')
      : units.size > 1
        ? t('review.sameUnit')
        : list.some((row) => row.slot?.side && row.side == null)
          ? t('review.pickSide')
          : list.some((row) => !row.slot?.gymId && !defaultId(row.id))
            ? t('review.unmapped')
            : rowsBox.querySelector(':invalid')
              ? t('review.invalid')
              : '';
  }

  async function refresh() {
    await tick();
    const error = problem();
    total = t('review.selected', { count: checked().length, total: sets.length });
    status = workout.sent ? t('review.stored') : error;
    blocked = !!error || workout.sent || sending;
  }

  function show() {
    if (!sets.length) {
      open = false;
      return;
    }
    if (inSettings) void checkTarget();
    rows = [...sets];
    locked = workout.sent;
    version++;
    describeTarget();
    refresh();
    if (!dialog.open) dialog.showModal();
  }

  $effect(() => {
    if (open && !dialog.open) untrack(show);
    else if (!open && dialog.open) dialog.close();
  });

  function setField(row, key, input) {
    if (input.validity.valid) row[key] = input.valueAsNumber;
    refresh();
  }

  function payload() {
    const entries = checked();
    return {
      id: workout.id,
      name: entries[0].planTitle,
      unit: entries[0].unit,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      rows: entries.map((r) => ({
        profile: r.id,
        id: r.slot?.gymId || defaultId(r.id),
        group: JSON.stringify([r.slot?.routineId || '', r.slot?.key || r.id]),
        count: r.count,
        weight: r.weight,
        side: r.slot?.side ? (r.side === 0 ? 'L' : 'R') : null,
        dbLoad: r.slot?.dbLoad,
        routineId: r.slot?.routineId,
        start: r.start,
        end: r.end,
      })),
    };
  }

  function failure(e) {
    if (!(e instanceof ApiError)) return e.message;
    if (e.status === 0) return t('review.interrupted');
    if (e.status === 401 && e.error === 'unauthenticated') return t('review.expired');
    if (e.error === 'draft-changed') return t('review.draftChanged');
    if (e.error === 'destination-changed') return t('review.destinationChanged');
    if (e.status === 409 && e.error === 'not-configured') return t('review.enterServer');
    if (e.status === 409 && e.error === 'secret-unreadable') return t('gym.unreadable');
    return t(ERRORS[e.status] || 'review.unconfirmed');
  }

  async function send() {
    if (workout.sent || sending) return;
    await refresh();
    if (blocked || sending || checking || changed || targetError) return;
    if (!destination) {
      credentials.open = true;
      status = t('review.enterServer');
      return;
    }
    sending = true;
    status = t('review.saving');
    let result;
    try {
      if (!(await workout.save())) {
        status = workout.error;
        return;
      }
      result = await api('POST', '/api/opengym/workout', {
        version: destination.version, revision: workout.revision, session: payload(),
      });
      if (!result?.ok) throw Error(t('review.noConfirmation'));
      workout.sent = true;
    } catch (e) {
      if (['destination-changed','not-configured'].includes(e.error)) await checkTarget();
      status = failure(e);
      const access = [400, 401, 403, 404].includes(e.status) && e.error !== 'unauthenticated';
      if (access || ['not-configured', 'secret-unreadable'].includes(e.error)) credentials.open = true;
    } finally {
      sending = false;
    }
    if (workout.sent) {
      show();
      await tick();
      status = result.duplicate
        ? t('review.duplicate')
        : t('review.success');
    }
  }

  async function startNew() {
    if (sending || (!workout.sent && !confirm(t('review.newConfirm')))) return;
    sending = true;
    try {
      await workout.discard();
      open = false;
      onNew(destination);
    } catch {
      status = t('review.discardFailed');
    } finally {
      sending = false;
    }
  }
</script>

<dialog
  id="review"
  aria-labelledby="reviewHeading"
  bind:this={dialog}
  oncancel={(e) => sending && e.preventDefault()}
  onclose={() => (open = false)}
>
  <div class="row">
    <h2 id="reviewHeading">{t('review.title')}</h2>
    <button id="reviewClose" aria-label={t('common.close')} disabled={sending} onclick={() => (open = false)}>×</button>
  </div>
  <p class="small" id="reviewIntro" hidden={locked}>
    {t('review.intro')}
  </p>
  <div id="setRows" bind:this={rowsBox}>
    {#key version}
      {#each rows as r, i (i)}
        {@const timed = isTimed(r.id)}
        <div class="setLine" class:skip={!r.include} class:hasSide={!!r.slot?.side}>
          <label
            ><input
              type="checkbox"
              checked={r.include}
              disabled={locked || sending}
              onchange={(e) => {
                r.include = e.currentTarget.checked;
                refresh();
              }}
            /><span
              ><strong>{setName(r) || exercises[r.id].name}</strong><small
                >{t('review.setLine', { number: i + 1, detected: formatNumber(r.detected) + (timed ? ' s' : '') })}</small
              ></span
            ></label
          >
          {#if r.slot?.side}
            <select
              aria-label={t('review.sideFor', { number: i + 1 })}
              value={r.side == null ? '' : String(r.side)}
              disabled={locked || sending}
              onchange={(e) => {
                const value = e.currentTarget.value;
                r.side = value === '' ? null : Number(value);
                refresh();
              }}
            >
              <option value="">{t('review.chooseSide')}</option>
              <option value="0">{t('side.left')}</option>
              <option value="1">{t('side.right')}</option>
            </select>
          {/if}
          <label
            >{t(timed ? 'review.seconds' : 'review.reps')}<input
              type="number"
              min="1"
              max={timed ? 21600 : 1000}
              step={timed ? '0.1' : '1'}
              required
              defaultValue={r.count ?? ''}
              disabled={locked || sending || !r.include}
              oninput={(e) => setField(r, 'count', e.currentTarget)}
            /></label
          ><label
            >{t(r.slot?.dbLoad === 'each' ? 'review.unitEach' : r.slot?.dbLoad === 'total' ? 'review.unitTotal' : 'review.unit', { unit: r.unit })}<input
              type="number"
              min="0"
              max={r.unit === 'lb' ? 4409 : 2000}
              step="any"
              required
              defaultValue={r.weight ?? ''}
              disabled={locked || sending || !r.include}
              oninput={(e) => setField(r, 'weight', e.currentTarget)}
            /></label
          >
        </div>
      {/each}
    {/key}
  </div>
  <div class="row summary">
    <strong id="reviewTotal">{total}</strong><button id="saveCsv" disabled={sending} onclick={() => downloadCsv(sets)}
      >{t('review.csv')}</button
    >
  </div>
  <div id="destination" hidden={locked}>
    <p id="destinationText">{destinationText}</p>
    {#if targetError}
      <p role="alert">{targetError} <button onclick={checkTarget}>{t('review.checkAgain')}</button></p>
    {:else if changed}
      <p>{t('review.changed', { base: workout.destination?.base ?? t('review.none') })}</p>
      <button id="confirmTarget" disabled={sending || checking} onclick={confirmTarget}>{t('review.confirmTarget')}</button>
    {/if}
    <details id="credentials" bind:this={credentials} hidden={!destination || checking}>
      <summary id="credentialsText">{t('review.changeAccess')}</summary>
      <p class="small">
        {t('gym.settingsBefore')}<a href="#/einstellungen/opengym" onclick={() => (open = false)}>{t('app.settings')}</a>{t('gym.settingsAfter')}
      </p>
    </details>
  </div>
  <p role="status" id="saveStatus">{status}</p>
  <div class="row">
    <button id="newSession" disabled={sending} onclick={startNew}>{t('training.newWorkout')}</button
    >
    {#if !locked && !checking && !targetError && !destination}
      <a class="primary" href="#/einstellungen/opengym" onclick={() => (open = false)}>{t('review.connect')}</a>
    {/if}
    <button class="primary" id="sendWorkout" hidden={locked || !destination} disabled={blocked || sending || changed || checking || !!targetError} onclick={send}
      >{t('review.send')}</button
    >
  </div>
</dialog>

<style>
  a.primary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    padding: 0 14px;
    border-radius: 11px;
    font-weight: 600;
    text-decoration: none;
  }
  a.primary:hover { background: #ff9979; }
  @media (max-width: 650px) {
    a.primary { font-size: 14px; }
    #review > .row:last-child { flex-wrap: wrap; }
  }
</style>
