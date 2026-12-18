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
  // controls. Edits go to the sets when the dialog closes or the training was sent, so the report
  // and the plan behind the dialog update then, like the old changed() call.
  import { onMount, tick, untrack } from 'svelte';
  import { api, ApiError } from '../lib/api.js';
  import { exercises, isTimed } from '../../../shared/exercises.js';
  import { defaultId } from '../../../shared/plans.js';

  // sets: the recorded sets ($state array of the app). workout: { id, sent } of this training,
  // held by the app so the ID stays the same in this tab. onNew resets the training screen.
  let { open = $bindable(false), sets, workout, onNew } = $props();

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
  let destination = null; // host of the stored openGym server, null without one
  // One row per set: the set and the values edited here ({ set, include, side, count, weight }).
  let rows = $state([]);
  let version = $state(0); // the row elements are built anew on each open
  let locked = $state(false); // the training was sent when the rows were built
  let sending = $state(false);
  let blocked = $state(false); // „An openGym senden“ is disabled
  let status = $state('');
  let total = $state('');
  let destinationText = $state('');
  let credentialsText = $state('openGym verbinden');

  onMount(async () => {
    try {
      const data = await api('GET', '/api/opengym');
      destination = data.configured ? new URL(data.base).host : null;
    } catch {
      destination = null;
    }
  });

  const checked = () => rows.filter((row) => row.include);

  function problem() {
    const list = checked();
    const units = new Set(list.map((row) => row.set.unit));
    return !list.length
      ? 'Wähle mindestens einen Satz aus.'
      : units.size > 1
        ? 'Wähle Sätze mit derselben Gewichtseinheit aus.'
        : list.some((row) => row.set.slot?.side && row.side == null)
          ? 'Bitte wähle für den einseitigen Satz links oder rechts.'
          : list.some((row) => !row.set.slot?.gymId && !defaultId(row.set.id))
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
    rows = sets.map((set) => ({ set, include: set.include, side: set.side, count: set.count, weight: set.weight }));
    locked = workout.sent;
    version++;
    credentials.open = !destination;
    destinationText = destination ? 'Ziel · ' + destination : 'Zum Senden mit openGym verbinden.';
    credentialsText = destination ? 'Zugang wechseln' : 'Zugang eingeben';
    refresh();
    if (!dialog.open) dialog.showModal();
  }

  // The sets with the values edited here, for the CSV while the dialog is open.
  const edited = () => rows.map(({ set, include, side, count, weight }) => ({ ...set, include, side, count, weight }));

  // The edited values go to the sets.
  function apply() {
    for (const { set, include, side, count, weight } of rows) Object.assign(set, { include, side, count, weight });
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
      name: entries[0].set.planTitle,
      unit: entries[0].set.unit,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      rows: entries.map(({ set: r, side, count, weight }) => ({
        profile: r.id,
        id: r.slot?.gymId || defaultId(r.id),
        group: JSON.stringify([r.slot?.routineId || '', r.slot?.key || r.id]),
        count,
        weight,
        side: r.slot?.side ? (side === 0 ? 'L' : 'R') : null,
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
    if (e.status === 409 && e.error === 'not-configured') return 'Trage Serveradresse und Token ein.';
    if (e.status === 409 && e.error === 'secret-unreadable')
      return 'Das API-Token für openGym kann nicht gelesen werden. Trage es unter Einstellungen neu ein.';
    return ERRORS[e.status] || 'Speichern nicht bestätigt. Prüfe die Verbindung und versuche es erneut.';
  }

  async function send() {
    if (workout.sent || sending) return;
    await refresh();
    if (blocked) return;
    if (!destination) {
      credentials.open = true;
      status = 'Trage Serveradresse und Token ein.';
      return;
    }
    sending = true;
    status = 'Training wird gespeichert …';
    let result;
    try {
      result = await api('POST', '/api/opengym/workout', { session: payload() });
      if (!result?.ok) throw Error('Keine Bestätigung erhalten.');
      workout.sent = true;
    } catch (e) {
      status = failure(e);
      const access = [400, 401, 403, 404].includes(e.status) && e.error !== 'unauthenticated';
      if (access || ['not-configured', 'secret-unreadable'].includes(e.error)) credentials.open = true;
    } finally {
      sending = false;
    }
    if (workout.sent) {
      apply();
      show();
      await tick();
      status = result.duplicate
        ? 'Dieses Training ist bereits in openGym gespeichert.'
        : 'Training erfolgreich in openGym gespeichert.';
    }
  }

  function startNew() {
    if (!workout.sent && !confirm('Neues Training starten? Alle bisherigen Sätze werden aus diesem Tab entfernt.')) return;
    workout.sent = false;
    workout.id = 'replens-' + crypto.randomUUID();
    sets.length = 0;
    onNew();
    open = false;
  }
</script>

<dialog
  id="review"
  aria-labelledby="reviewHeading"
  bind:this={dialog}
  oncancel={(e) => sending && e.preventDefault()}
  onclose={() => {
    apply();
    open = false;
  }}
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
      {#each rows as row, i (i)}
        {@const r = row.set}
        {@const timed = isTimed(r.id)}
        <div class="setLine" class:skip={!row.include} class:hasSide={!!r.slot?.side}>
          <label
            ><input
              type="checkbox"
              checked={row.include}
              disabled={locked || sending}
              onchange={(e) => {
                row.include = e.currentTarget.checked;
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
              value={row.side == null ? '' : String(row.side)}
              disabled={locked || sending}
              onchange={(e) => {
                const value = e.currentTarget.value;
                row.side = value === '' ? null : Number(value);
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
              defaultValue={row.count ?? ''}
              disabled={locked || sending || !row.include}
              oninput={(e) => setField(row, 'count', e.currentTarget)}
            /></label
          ><label
            >{r.unit + (r.slot?.dbLoad === 'each' ? ' je Hantel' : r.slot?.dbLoad === 'total' ? ' gesamt' : '')}<input
              type="number"
              min="0"
              max={r.unit === 'lb' ? 4409 : 2000}
              step="any"
              required
              defaultValue={row.weight ?? ''}
              disabled={locked || sending || !row.include}
              oninput={(e) => setField(row, 'weight', e.currentTarget)}
            /></label
          >
        </div>
      {/each}
    {/key}
  </div>
  <div class="row summary">
    <strong id="reviewTotal">{total}</strong><button id="saveCsv" disabled={sending} onclick={() => downloadCsv(edited())}
      >Alle Sätze als CSV</button
    >
  </div>
  <div id="destination" hidden={locked}>
    <p id="destinationText">{destinationText}</p>
    <details id="credentials" bind:this={credentials}>
      <summary id="credentialsText">{credentialsText}</summary>
      <p class="small">
        Serveradresse und API-Token trägst du in RepLens unter <a href="#/einstellungen">Einstellungen</a> ein.
      </p>
    </details>
  </div>
  <p role="status" id="saveStatus">{status}</p>
  <div class="row">
    <button id="newSession" disabled={sending} onclick={startNew}>Neues Training</button
    ><button class="primary" id="sendWorkout" hidden={locked} disabled={blocked || sending} onclick={send}
      >An openGym senden</button
    >
  </div>
</dialog>
