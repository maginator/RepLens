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
  import { defaultId } from '../../../shared/plans.js';

  // sets: the recorded sets ($state array of the app). workout: { id, sent } of this training,
  // held by the app so the ID stays the same in this tab. onNew resets the training screen.
  let { open = $bindable(false), sets, workout, onNew, inSettings } = $props();

  const ERRORS = {
    400: 'Prüfe Serveradresse und API-Token.',
    401: 'Das Token ist ungültig oder abgelaufen.',
    403: 'Für dieses Token fehlt „Workouts · Direkt ändern“. Bitte ein passendes Token eintragen.',
    404: 'Die API ist unter dieser Serveradresse nicht verfügbar.',
    409: 'Der Verlauf hat sich geändert. Prüfe den Eintrag in openGym vor einem neuen Versuch.',
    412: 'Einheit stimmt nicht mit openGym überein. Prüfe kg und lb.',
    413: 'Der Trainingsverlauf ist für die Übertragung zu groß.',
    422: 'Prüfe Werte, Seiten und Einheiten. Ein Workout darf maximal 24 Stunden umfassen.',
    429: 'Zu viele Anfragen. Bitte später noch einmal versuchen.',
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
  let credentialsText = $state('openGym verbinden');

  async function checkTarget() {
    checking = true;
    targetError = '';
    try {
      destination = await readDestination();
    } catch {
      destination = null;
      targetError = 'Verbindung zu openGym konnte nicht geprüft werden.';
    } finally {
      checking = false;
      if (open) describeTarget();
    }
  }
  onMount(() => { if (!inSettings) void checkTarget(); });

  function describeTarget() {
    credentials.open = !destination && !checking;
    destinationText = checking ? 'Ziel wird geprüft …' : destination ? 'Ziel · ' + destination.base : 'Zum Senden mit openGym verbinden.';
    credentialsText = destination ? 'Zugang wechseln' : 'Zugang eingeben';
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
      ? 'Wähle mindestens einen Satz aus.'
      : units.size > 1
        ? 'Wähle Sätze mit derselben Gewichtseinheit aus.'
        : list.some((row) => row.slot?.side && row.side == null)
          ? 'Bitte wähle für den einseitigen Satz links oder rechts.'
          : list.some((row) => !row.slot?.gymId && !defaultId(row.id))
            ? 'Für eine Übung fehlt die Zuordnung zu openGym.'
            : rowsBox.querySelector(':invalid')
              ? 'Prüfe die markierten Werte.'
              : '';
  }

  async function refresh() {
    await tick();
    const error = problem();
    total = checked().length + ' / ' + sets.length + ' ausgewählt';
    status = workout.sent ? 'In openGym gespeichert.' : error;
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
    if (e.status === 0) return 'Verbindung unterbrochen. Versuche es erneut.';
    if (e.status === 401 && e.error === 'unauthenticated')
      return 'Deine Anmeldung ist abgelaufen. Melde dich an und sende das Training erneut.';
    if (e.error === 'draft-changed') return 'Der Entwurf wurde inzwischen geändert. Prüfe den aktuellen Stand vor dem Senden.';
    if (e.error === 'destination-changed') return 'Die openGym-Verbindung wurde geändert. Prüfe das neue Ziel.';
    if (e.status === 409 && e.error === 'not-configured') return 'Trage Serveradresse und Token ein.';
    if (e.status === 409 && e.error === 'secret-unreadable')
      return 'Das API-Token für openGym kann nicht gelesen werden. Trage es unter Einstellungen neu ein.';
    return ERRORS[e.status] || 'Speichern nicht bestätigt. Prüfe die Verbindung und versuche es erneut.';
  }

  async function send() {
    if (workout.sent || sending) return;
    await refresh();
    if (blocked || sending || checking || changed || targetError) return;
    if (!destination) {
      credentials.open = true;
      status = 'Trage Serveradresse und Token ein.';
      return;
    }
    sending = true;
    status = 'Training wird gespeichert …';
    let result;
    try {
      if (!(await workout.save())) {
        status = workout.error;
        return;
      }
      result = await api('POST', '/api/opengym/workout', {
        version: destination.version, revision: workout.revision, session: payload(),
      });
      if (!result?.ok) throw Error('Keine Bestätigung erhalten.');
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
        ? 'Dieses Training ist bereits in openGym gespeichert.'
        : 'Training erfolgreich in openGym gespeichert.';
    }
  }

  async function startNew() {
    if (sending || (!workout.sent && !confirm('Neues Training starten und den bisherigen Entwurf löschen?'))) return;
    sending = true;
    try {
      await workout.discard();
      open = false;
      onNew(destination);
    } catch {
      status = 'Entwurf konnte nicht entfernt werden. Die Sätze bleiben erhalten.';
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
    <h2 id="reviewHeading">Training abschließen</h2>
    <button id="reviewClose" aria-label="Schließen" disabled={sending} onclick={() => (open = false)}>×</button>
  </div>
  <p class="small" id="reviewIntro" hidden={locked}>
    Wähle die Sätze aus, die du speichern möchtest. Prüfe Wiederholungen und Gewicht. Für
    Körpergewicht ohne Zusatzlast trägst du 0 ein.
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
              ><strong>{r.slot?.name || exercises[r.id].name}</strong><small
                >{'Satz ' + (i + 1) + ' · erkannt ' + r.detected.toLocaleString('de-DE') + (timed ? ' s' : '')}</small
              ></span
            ></label
          >
          {#if r.slot?.side}
            <select
              aria-label={'Seite für Satz ' + (i + 1)}
              value={r.side == null ? '' : String(r.side)}
              disabled={locked || sending}
              onchange={(e) => {
                const value = e.currentTarget.value;
                r.side = value === '' ? null : Number(value);
                refresh();
              }}
            >
              <option value="">Seite wählen</option>
              <option value="0">Links</option>
              <option value="1">Rechts</option>
            </select>
          {/if}
          <label
            >{timed ? 'Sekunden' : 'Wdh.'}<input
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
            >{r.unit + (r.slot?.dbLoad === 'each' ? ' je Hantel' : r.slot?.dbLoad === 'total' ? ' gesamt' : '')}<input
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
      >Alle Sätze als CSV</button
    >
  </div>
  <div id="destination" hidden={locked}>
    <p id="destinationText">{destinationText}</p>
    {#if targetError}
      <p role="alert">{targetError} <button onclick={checkTarget}>Erneut prüfen</button></p>
    {:else if changed}
      <p>Der openGym-Zugang wurde neu eingerichtet oder geändert. Bisheriges Ziel · {workout.destination?.base ?? 'Kein Ziel'}</p>
      <button id="confirmTarget" disabled={sending || checking} onclick={confirmTarget}>Neues Ziel bestätigen</button>
    {/if}
    <details id="credentials" bind:this={credentials}>
      <summary id="credentialsText">{credentialsText}</summary>
      <p class="small">
        Serveradresse und API-Token trägst du in RepLens unter <a href="#/einstellungen/opengym" onclick={() => (open = false)}>Einstellungen</a> ein.
      </p>
    </details>
  </div>
  <p role="status" id="saveStatus">{status}</p>
  <div class="row">
    <button id="newSession" disabled={sending} onclick={startNew}>Neues Training</button
    ><button class="primary" id="sendWorkout" hidden={locked} disabled={blocked || sending || changed || checking || !!targetError} onclick={send}
      >An openGym senden</button
    >
  </div>
</dialog>
