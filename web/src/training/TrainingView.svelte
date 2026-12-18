<script>
  // Training screen, ported from public/app.js. It owns the set in progress (SetFlow), the
  // plan (PlanState), the camera source and the animation loop. The plain objects flow, plan
  // and source are not reactive; ui() bumps tick after they change, like the old ui() call.
  import { onMount, onDestroy, untrack } from 'svelte';
  import { api } from '../lib/api.js';
  import { session } from '../lib/session.svelte.js';
  import { CameraSource } from './camera-source.js';
  import { loadPose } from '../lib/pose.js';
  import { drawGraph } from '../lib/drawing.js';
  import { frameGeometry, requestPortrait } from '../../../shared/camera.js';
  import { recordSet } from './record.js';
  import { createTracker } from './tracking.js';
  import { Lesson } from '../../../shared/calibration.js';
  import { changeMapping, personalSettings } from '../../../shared/preferences.js';
  import { exercises, isTimed } from '../../../shared/exercises.js';
  import { SetFlow, exerciseFor } from '../../../shared/setflow.js';
  import { slotResult, progressText } from '../../../shared/planstate.js';
  import {
    time,
    exerciseTexts,
    phaseLabels,
    tuneLabel,
    loadLabel,
    personalTexts,
  } from '../../../shared/texts.js';
  import CameraPanel from './CameraPanel.svelte';
  import CameraDialog from './CameraDialog.svelte';
  import GymDialog from './GymDialog.svelte';
  import PlanPanel from './PlanPanel.svelte';
  import SetPanel from './SetPanel.svelte';
  import ReportPanel from './ReportPanel.svelte';
  import PersonalDialog from './PersonalDialog.svelte';
  import { downloadCsv } from './ReviewDialog.svelte';

  // header(nav, tools): the app header with the training links and buttons.
  // sets: recorded sets of this training ($state array of the app, kept across sign-ins).
  // finished: the training was sent; onReviewOpen opens the review dialog.
  let { header, workout, sets, finished = false, onReviewOpen = () => {} } = $props();

  const flow = new SetFlow(); // set in progress: mode, exercise, timing, side
  // The parent keys the view by workout, so these references live until the next training.
  const {plan, selection: initial, sets: recorded} = untrack(() => workout);
  const source = new CameraSource();
  const now = () => performance.now() / 1000;
  let shownLoad = ''; // loadKey() whose weight is in the weight field

  let tick = $state(0);
  let exercise = $state(initial.exercise ?? plan.slots[0].key);
  let side = $state(initial.side ?? 'auto');
  let format = $state(initial.format ?? 'original');
  let cameraChoice = $state('rtsp');
  let devices = $state([]);
  let height = $state(initial.height ?? null);
  let weight = $state(initial.weight ?? null);
  let weightMax = $state(2000);
  let weightLabel = $state('Gewicht · kg');
  let settingsOpen = $state(false);
  let notice = $state('');
  let focused = $state(false);
  let dims = $state({ w: 0, h: 0 }); // size of the camera input, 0 while unknown
  let ipCamera = $state(null); // stored camera of the IP source: { id, name, secure, frame }
  let fingerprint = $state('');
  let pairOpen = $state(false);
  let gymOpen = $state(false);
  let personalOpen = $state(false);
  let personal = $state({});
  let reportShown = $state(recorded.length > 0);
  let selectedSet = $state(initial.selectedSet ?? 0);
  let askingPortrait = $state(false);
  let texts = $state({});
  let phases = $state([]);
  const live = $state({
    degrees: '–',
    total: '0',
    clock: '00:00',
    cue: '',
    tag: '○ KAMERA AUS',
    a: '–',
    b: '–',
    path: '–',
    last: '',
    phase: 0,
    inclination: '–',
    countdown: '',
    countdownHidden: true,
    tempoHidden: false,
    restClock: '00:00',
    focusRest: '',
  });

  let camera, setPanel, heightInput;
  let video = $state(), chart = $state(); // bound from CameraPanel and SetPanel
  const dayStamp = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });

  const selectedSlot = () => plan.slot(exercise);
  const profile = () => selectedSlot()?.profile || exercise;
  const loadKey = () => JSON.stringify([plan.key, exercise]);
  const message = (text = '') => (notice = text);

  $effect(() => {
    workout.selection = {exercise, side, format, height, weight:weight??null, selectedSet};
  });

  function exerciseChoices() {
    return {
      title: plan.title,
      planned: plan.slots.filter((item) => item.profile).map((item) => ({ value: item.key, label: item.name })),
      free: Object.entries(exercises)
        .filter(([id]) => plan.active || !plan.slots.some((item) => item.profile === id))
        .map(([id, value]) => ({ value: id, label: value.name })),
    };
  }
  const choices = $derived.by(() => (tick, exerciseChoices()));

  // Control states of the whole screen, from the old ui(), planView() and updateLayout().
  const view = $derived.by(() => {
    tick;
    const mode = flow.mode,
      running = mode === 'run',
      busy = flow.active,
      loading = mode === 'loading',
      stream = !!source.stream,
      ip = !!source.receiver;
    const planBusy = busy || loading;

    let next = null,
      done = 0;
    const rows = plan.slots.map((item) => {
      const sides = item.side ? [0, 1] : [0];
      const items = sides.flatMap((s) => plan.completed(sets, item, s).slice(0, item.sets));
      const full = item.profile && items.length === item.sets * sides.length;
      if (item.profile && !full && !next) next = item;
      if (full) done++;
      return {
        item,
        chosen: item.key === exercise,
        info: item.profile ? plan.info(sets, item) : '–',
        result: slotResult(item, items, full),
      };
    });
    const current = selectedSlot();

    const w = (stream && dims.w) || 720,
      h = (stream && dims.h) || 1280;
    const g = frameGeometry(w, h, format);
    const origin = ip ? 'IP-Kamera · ' + source.stream?.protocol : source.stream?.getVideoTracks()[0]?.label || 'Browserkamera';
    const note = g.sw !== w ? 'Mittiger Zuschnitt auf ' + g.width + ' × ' + g.height : g.turn ? '90° gedreht · Ganzes Bild' : 'Ganzes Bild';
    const known = stream && !!dims.w;

    return {
      rows,
      progress: progressText(done, plan.slots.filter((s) => s.profile).length, plan.slots.length),
      next: next && {
        item: next,
        text: 'Weiter · ' + next.name + (next.side ? (plan.nextSide(sets, next) ? ' · rechts' : ' · links') : ''),
      },
      target: current ? current.goal + ' · ' + current.load + '  |  ' + plan.info(sets, current) : 'Freies Training',
      planBusy,
      reviewDisabled: planBusy || !sets.length,
      reviewQuickHidden: !sets.length,
      reviewQuick: finished ? 'Neues Training' : 'Abschließen',
      correctDisabled: finished || planBusy,
      gymDisabled: planBusy,

      portrait: stream && g.width < g.height,
      ratio: Math.min(1, g.width / g.height),
      sourceInfoHidden: !known,
      whole: g.turn ? 'Drehung zurücksetzen' : 'Ganzes Bild zeigen',
      wholeHidden: format === 'original' || busy || loading,
      sourceLabel: known ? origin + (ip ? ' · Vorschau ' : ' · Eingang ') + w + ' × ' + h + ' · ' + note : '',
      frameSize: known ? g.width + ' × ' + g.height + (g.sw !== w ? ' · Zuschnitt' : '') : '',
      askPortraitHidden: !stream || ip || busy || loading || dims.h > dims.w,

      standbyHidden: stream && !loading,
      stopHidden: !stream || loading,
      stopDisabled: busy,
      webcamHidden: loading || cameraChoice !== 'rtsp',
      noticeHidden: !stream || loading,
      restHidden: !flow.lastEnd || busy || finished,
      settingsToggleDisabled: running || mode === 'count' || mode === 'learn',
      tuneDisabled: loading || (busy && mode !== 'learn'),
      tune: tuneLabel(mode, profile(), flow.exercise, !!flow.settings?.data),
      focusHidden: !stream,
      standbyHint: loading ? 'Verbindung und Bewegungserkennung starten …' : 'Verbinde deine Kamera für die Live-Analyse.',
      startDisabled: !stream || mode === 'learn' || mode === 'calibrate' || loading || finished,
      weightDisabled: busy || loading || finished,
      start: finished
        ? 'Training gespeichert'
        : running
          ? 'Satz beenden'
          : mode === 'count'
            ? 'Abbrechen'
            : 'Satz starten · 5 s',
      scaleDisabled: !stream || running || mode === 'learn' || mode === 'count' || loading,
      scale: mode === 'calibrate' ? 'Abbrechen' : source.scale ? 'Maßstab erneuern' : 'Maßstab in cm',
      connect: loading ? 'Abbrechen' : stream ? 'Kamera aus' : 'Kamera verbinden',
      connectPrimary: !stream,
      controlsDisabled: busy || loading,
      status: {
        loading: 'Wird vorbereitet',
        off: 'Bereit',
        preview: 'Vorschau',
        run: 'Satz läuft',
        count: 'Start in 5 Sekunden',
        learn: 'Profil messen',
        calibrate: 'Maßstab',
        done: 'Satz beendet',
      }[mode],
    };
  });

  // After a change of flow, plan or source: refresh the controls and the mode's texts.
  function ui() {
    tick++;
    const mode = flow.mode;
    workout.busy = flow.active || mode === 'loading';
    document.body.dataset.mode = mode;
    if (flow.lastEnd) live.focusRest = 'Pause ' + time(now() - flow.lastEnd);
    if (mode === 'done') live.restClock = time(now() - flow.lastEnd);
    if (mode === 'count' || mode === 'run') settingsOpen = false;
    if (!source.stream && focused) focused = false;
    live.countdownHidden = mode !== 'count';
    live.tag = source.stream ? (source.receiver ? '● ' + source.stream.protocol : '● KAMERA AN') : '○ KAMERA AUS';
    live.cue = {
      loading: source.receiver ? 'RTSP-Verbindung und Analyse starten …' : 'Kamerazugriff erlauben · Modell wird geladen',
      off: 'IP-Kamera oder Webcam verbinden',
      preview: 'Position einnehmen',
      count: 'Startposition einnehmen',
      run: 'Startposition kurz halten',
      learn: 'Position einnehmen',
      calibrate: 'Aufrecht stehen · Kopf bis Füße im Bild',
      done: 'Auswertung unter dem Kamerabild',
    }[mode];
  }

  function drawChart(t) {
    if (chart) drawGraph(t, chart, flow.traces);
  }

  const tracker = createTracker({
    flow, source, live, profile, target: () => selectedSlot()?.max, height: () => height,
    drawChart, message, ui, endLesson,
  });

  function changeLoad() {
    if (shownLoad === loadKey()) return;
    shownLoad = loadKey();
    const slot = selectedSlot();
    const saved = sets.findLast((r) => r.loadKey === shownLoad);
    const value =
      saved?.weight ?? slot?.weight ?? (['crunch', 'front', 'hold', 'dip', 'pull', 'push', 'squat'].includes(profile()) ? 0 : null);
    weight = value;
    const unit = plan.unit(slot);
    weightMax = unit === 'lb' ? 4409 : 2000;
    weightLabel = loadLabel(unit, slot);
  }

  function stepWeight(delta) {
    weight = Math.max(0, Math.min(weightMax, Number(weight) + delta));
  }

  // New exercise, side or profile: counting starts over with fresh texts.
  function setup() {
    const id = profile();
    const item = selectedSlot();
    const settings = personalSettings(plan.scope(item), item, id, side);
    flow.prepare(exerciseFor(id, item, settings.data), settings);
    live.inclination = '–';
    changeLoad();
    texts = { ...exerciseTexts(id, flow.exercise), forearmHidden: id !== 'push' };
    phases = phaseLabels(id, flow.exercise);
    live.clock = '00:00';
    tracker.show(null, 0, 0);
    drawChart(0);
  }

  // The old ex.onchange / side.onchange. fromExercise: the user picked an exercise.
  function exerciseChanged(fromExercise = false) {
    if (fromExercise) side = selectedSlot()?.side ? '0' : 'auto';
    flow.mode = source.stream ? 'preview' : 'off';
    camera?.clearLayer();
    setup();
    ui();
    message();
  }

  function selectExercise(item) {
    exercise = item.key;
    side = item.side ? String(plan.nextSide(sets, item)) : 'auto';
    exerciseChanged();
    document.getElementById('screen')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  async function assignProfile(item, id) {
    const stored = changeMapping(plan.active.data.scope, item, id);
    const current = exercise;
    plan.remap();
    const updated = plan.slot(item.key);
    if (updated.profile) selectExercise(updated);
    else {
      const { planned, free } = exerciseChoices();
      const values = [...planned, ...free].map((o) => o.value);
      exercise = values.includes(current) ? current : values[0];
      exerciseChanged();
    }
    if (!(await stored)) message('Der Server konnte die Zuordnung nicht speichern. Sie gilt vorerst nur in diesem Tab.');
  }

  function applyRoutine(routine) {
    plan.apply(routine);
    if (routine && !sets.length) workout.destination = plan.imported.destination;
    const first = plan.slots.find((item) => item.profile);
    if (first) selectExercise(first);
    else {
      exercise = exerciseChoices().free[0].value;
      exerciseChanged();
      document.getElementById('planbox')?.scrollIntoView({ block: 'start' });
      message('Prüfe die Bewegungsprofile im Plan. Bei einfachen Satzvorgaben kannst du selbst ein Profil wählen.');
    }
  }

  // Camera choices: IP camera, the default camera and the browser's video inputs.
  async function cameras() {
    let list = [];
    try {
      list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput' && d.deviceId);
    } catch {
      // no device list without permission or media devices
    }
    const current = source.stream?.getVideoTracks?.()[0]?.getSettings().deviceId || cameraChoice;
    devices = list.map((d, i) => ({ id: d.deviceId, label: d.label || 'Kamera ' + (i + 1) }));
    cameraChoice = current === 'rtsp' || list.some((d) => d.deviceId === current) ? current : '';
  }

  function openPair(print = '') {
    fingerprint = print;
    pairOpen = true;
  }

  function connectStored(stored) {
    ipCamera = stored;
    cameraChoice = 'rtsp';
    connect();
  }

  function disconnect() {
    if (flow.mode === 'run') finish();
    flow.lesson = null;
    personalOpen = false;
    source.stop();
    flow.mode = 'off';
    camera?.reset();
    dims = { w: 0, h: 0 };
    setup();
    ui();
    message();
  }

  async function connect() {
    const ip = cameraChoice === 'rtsp',
      id = cameraChoice;
    disconnect();
    if (ip && !ipCamera) return openPair();
    const key = source.token;
    flow.mode = 'loading';
    if (ip) format = ipCamera.frame === 'portrait' ? 'original' : ipCamera.frame;
    try {
      const pending = ip
        ? source.receive(ipCamera, imageResized, () => {
            disconnect();
            message('RTSP-Verbindung unterbrochen. Bitte neu verbinden.');
          })
        : navigator.mediaDevices.getUserMedia({
            video: { resizeMode: { ideal: 'none' }, ...(id ? { deviceId: { exact: id } } : {}) },
            audio: false,
          });
      ui();
      const fresh = await pending;
      if (key !== source.token) {
        fresh.getTracks?.().forEach((tr) => tr.stop());
        return;
      }
      source.stream = fresh;
      if (ip) {
        dims = { w: fresh.canvas.width, h: fresh.canvas.height };
        camera.showCanvas();
        camera.grab(source.stream, format);
      } else {
        video.srcObject = source.stream;
        source.stream.getVideoTracks()[0].onended = () => {
          if (key === source.token) {
            disconnect();
            message('Kamera getrennt. Bitte neu verbinden.');
          }
        };
        await video.play();
        if (key !== source.token) return;
        dims = { w: video.videoWidth, h: video.videoHeight };
        await cameras();
      }
      if (key !== source.token) return;
      if (!source.pose) {
        const model = await loadPose(profile);
        if (key !== source.token) {
          model.close();
          return;
        }
        source.pose = model;
      }
      flow.mode = 'preview';
      settingsOpen = false;
      ui();
    } catch (err) {
      if (key !== source.token) return;
      const hasImage = !!source.stream;
      disconnect();
      if (ip && err.fingerprint) return openPair(err.fingerprint);
      if (err.status === 401 && err.error === 'unauthenticated') session.authenticated = false;
      message(
        hasImage
          ? 'Vorschau oder Bewegungsanalyse konnte nicht starten. Bitte Seite neu laden.'
          : ip
            ? err.message
            : err.name === 'NotAllowedError'
              ? 'Bitte den Kamerazugriff im Browser und im Betriebssystem erlauben.'
              : 'Kamera nicht verfügbar. Bitte eine andere Kamera wählen.',
      );
    }
  }

  function cameraChanged() {
    if (cameraChoice === 'rtsp') {
      disconnect();
      openPair();
    } else if (source.stream) connect();
    else ui();
  }

  async function askPortrait() {
    if (!source.stream || source.receiver || flow.active) return;
    const key = source.token;
    askingPortrait = true;
    try {
      const ok = await requestPortrait(source.stream.getVideoTracks()[0]);
      if (key !== source.token) return;
      format = 'original';
      formatChanged();
      message(ok ? 'Hochformat angefordert. Prüfe die Eingangsgröße.' : 'Diese Webcam liefert kein direktes Hochformat.');
    } catch {
      if (key === source.token) message('Hochformat nicht verfügbar.');
    } finally {
      askingPortrait = false;
    }
  }

  function formatChanged() {
    const calibrated = !!source.scale;
    source.scale = null;
    source.videoTime = -1;
    camera.clearLayer();
    tick++;
    if (flow.mode === 'preview') live.degrees = '–';
    message(calibrated ? 'Bildformat geändert. Bitte für Wegmessungen neu kalibrieren.' : '');
    // An IP camera keeps its format for the next connection.
    if (cameraChoice === 'rtsp' && ipCamera && ipCamera.frame !== format) {
      ipCamera.frame = format;
      api('PATCH', '/api/cameras/' + encodeURIComponent(ipCamera.id), { frame: format }).catch(() => {});
    }
  }

  function videoResized() {
    if (source.receiver || !source.stream) return;
    dims = { w: video.videoWidth, h: video.videoHeight };
    imageResized();
  }

  function imageResized() {
    if (source.receiver) dims = { w: source.stream.canvas.width, h: source.stream.canvas.height };
    if (source.scale && dims.w) {
      source.scale = null;
      message('Kameraformat geändert. Bitte vor dem nächsten Satz neu kalibrieren.');
    }
    tick++;
    source.videoTime = -1;
    camera.clearLayer();
  }

  function scale() {
    if (flow.mode === 'calibrate') {
      flow.mode = 'preview';
      ui();
      return;
    }
    if (!height || !heightInput.checkValidity()) {
      message('Bitte zuerst deine Körpergröße in cm eingeben (90–240).');
      heightInput.focus();
      return;
    }
    message();
    flow.mode = 'calibrate';
    source.scale = null;
    flow.points = [];
    flow.deadline = now() + 7;
    setup();
    ui();
  }

  function openPersonal(result = null) {
    flow.measured = result;
    personal = {
      texts: personalTexts({
        id: profile(),
        e: flow.exercise,
        choice: side,
        result,
        saved: result || flow.settings.data,
        connected: !!source.stream,
      }),
      resetHidden: !flow.settings.data || !!result,
      learnDisabled: !source.stream,
      learnPrimary: !result,
      acceptHidden: !result,
    };
    personalOpen = true;
  }

  function endLesson(result = null) {
    flow.lesson = null;
    flow.mode = source.stream ? 'preview' : 'off';
    setup();
    ui();
    if (result) openPersonal(result);
  }

  async function applyPersonal(value) {
    const stored = flow.settings.save(value);
    personalOpen = false;
    exerciseChanged();
    if (!(await stored)) message('Der Server konnte die Kalibrierung nicht speichern. Sie gilt vorerst nur in diesem Tab.');
  }

  function learn() {
    if (!source.stream) return;
    personalOpen = false;
    message();
    settingsOpen = false;
    flow.lesson = new Lesson(profile());
    flow.mode = 'learn';
    flow.deadline = now() + 5;
    setup();
    ui();
    texts.countLabel = isTimed(profile()) ? 'Messen · s' : 'Messen · Wdh.';
    live.total = '0 / 3';
    live.countdownHidden = false;
    live.countdown = '5';
    document.getElementById('screen')?.scrollIntoView({ block: 'center' });
  }

  function finish() {
    const id = profile(),
      slot = selectedSlot();
    flow.lastEnd = now();
    const r = recordSet({
      id, slot, plan, flow, side, weight, scale: source.scale,
      loadKey: loadKey(), index: sets.length, now: flow.lastEnd,
    });
    sets.push(r);
    workout.selection = {exercise, side, format, height, weight:weight??null, selectedSet:sets.length-1};
    flow.mode = 'done';
    ui();
    live.clock = time(r.duration);
    source.wake?.release().catch(() => {});
    source.wake = null;
    reportShown = true;
    selectedSet = sets.length - 1;
  }

  function correct(value) {
    const row = sets[selectedSet];
    row.count = value;
    row.include = row.count > 0;
  }

  export function endRunning() {
    if (flow.mode === 'run') finish();
  }

  function start() {
    if (flow.mode === 'run') {
      finish();
      if (!focused) document.getElementById('report')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    if (flow.mode === 'count') {
      flow.mode = 'preview';
      ui();
      return;
    }
    if (finished || (flow.mode !== 'preview' && flow.mode !== 'done')) return;
    if (!setPanel.weightValid()) return;
    message();
    flow.mode = 'count';
    flow.deadline = now() + 5;
    live.countdown = '5';
    setup();
    ui();
  }

  // The space bar starts and ends a set, unless a dialog or a control has the focus.
  function keydown(ev) {
    if (
      !document.querySelector('dialog[open]') &&
      ev.code === 'Space' &&
      !ev.repeat &&
      !['INPUT', 'SELECT', 'BUTTON', 'SUMMARY'].includes(document.activeElement?.tagName) &&
      !view.startDisabled
    ) {
      ev.preventDefault();
      start();
    }
  }

  function toggleFocus() {
    focused = !focused;
    if (focused) window.scrollTo(0, 0);
  }

  let frameRequest = 0;
  let destroyed = false; // set when the view unmounts; a late wake lock is released then
  function loop() {
    const t = now();
    if (flow.lastEnd && !view.restHidden) {
      const elapsed = time(t - flow.lastEnd);
      live.restClock = elapsed;
      live.focusRest = 'Pause ' + elapsed;
    }
    if (flow.mode === 'learn') {
      live.countdownHidden = t >= flow.deadline;
      if (t < flow.deadline) live.countdown = String(Math.ceil(flow.deadline - t));
      if (t > flow.deadline + 65) {
        endLesson();
        message('Keine vollständige Messung. Kamera und Startposition prüfen und erneut versuchen.');
      }
    }
    if (flow.mode === 'count') {
      if (t >= flow.deadline) {
        flow.begin(t);
        ui();
        navigator.wakeLock
          ?.request('screen')
          .then((lock) => {
            if (flow.mode === 'run' && !destroyed) source.wake = lock;
            else lock.release();
          })
          .catch(() => {});
      } else live.countdown = String(Math.ceil(flow.deadline - t));
    }
    if (flow.mode !== 'loading') {
      try {
        const frame = source.read(t, video, camera, format);
        if (frame) {
          tracker.track(frame.p, t, frame.width, frame.height, camera, side);
          if (frame.stalled) live.cue = 'Kein aktuelles Kamerabild';
        }
      } catch (err) {
        disconnect();
        message('Tracking unterbrochen. ' + err.message);
      }
    }
    frameRequest = requestAnimationFrame(loop);
  }

  // Focus mode changes the chart size; redraw it once the layout settled.
  $effect(() => {
    focused;
    requestAnimationFrame(() => drawChart(flow.mode === 'run' ? now() - flow.started : flow.traces.at(-1)?.[0] || 0));
  });

  function leave() {
    if (source.stream || flow.mode === 'loading') disconnect();
  }

  setup();
  if (Object.hasOwn(initial, 'weight')) weight = initial.weight;
  if (recorded.length) flow.lastEnd = now() - Math.max(0, Date.now() - recorded.at(-1).end) / 1000;
  ui();

  onMount(() => {
    cameras();
    navigator.mediaDevices?.addEventListener('devicechange', cameras);
    frameRequest = requestAnimationFrame(loop);
    return () => navigator.mediaDevices?.removeEventListener('devicechange', cameras);
  });

  onDestroy(() => {
    destroyed = true;
    workout.busy = false;
    cancelAnimationFrame(frameRequest);
    // Leaving the screen mid-set (Einstellungen, Abmelden) records the set like „Kamera aus“.
    if (flow.mode === 'run') finish();
    flow.mode = 'off';
    source.dispose();
    delete document.body.dataset.mode;
  });
</script>

<svelte:window onkeydown={keydown} onpagehide={leave} />

{#snippet nav()}<a href="#planbox">Trainingsplan</a><button id="reviewOpen" disabled={view.reviewDisabled} onclick={onReviewOpen}
    >Abschluss <span id="setCount">{sets.length}</span></button
  >{/snippet}

{#snippet tools()}
  <div class="row">
    <button id="gymOpen" aria-haspopup="dialog" disabled={view.gymDisabled} onclick={() => (gymOpen = true)}>
      <svg viewBox="0 0 24 24">
        <path d="M9 15l6-6m-2-3 2-2a4.25 4.25 0 016 6l-4 4a4.25 4.25 0 01-6 0m0 4-2 2a4.25 4.25 0 01-6-6l4-4a4.25 4.25 0 016 0" /></svg
      >openGym
    </button>
    <button id="wifi" aria-haspopup="dialog" disabled={view.controlsDisabled} onclick={() => openPair()}>
      <svg viewBox="0 0 24 24">
        <rect x="2" y="6" width="13" height="12" rx="3" />
        <path d="M15 10l7-4v12l-7-4" /></svg
      >IP-Kamera
    </button>
  </div>
{/snippet}

{@render header(nav, tools)}

<PersonalDialog
  bind:open={personalOpen}
  texts={personal.texts}
  resetHidden={personal.resetHidden}
  learnDisabled={personal.learnDisabled}
  learnPrimary={personal.learnPrimary}
  acceptHidden={personal.acceptHidden}
  onReset={() => applyPersonal(null)}
  onLearn={learn}
  onAccept={() => applyPersonal(flow.measured)}
/>
<GymDialog bind:open={gymOpen} {plan} onApply={applyRoutine} />
<CameraDialog bind:open={pairOpen} bind:fingerprint cameraId={ipCamera?.id} onConnect={connectStored} />

<div id="training" class="sessionHead">
  <div>
    <span class="kicker" id="dayStamp">{dayStamp}</span>
    <h2 id="sessionName">{choices.title}</h2>
    {#if sets.length && !finished && !workout.error}
      <small id="draftStatus">{workout.saving ? 'Entwurf wird gespeichert …' : 'Entwurf gespeichert'}</small>
    {/if}
  </div>
  <div class="row">
    <div id="rest" hidden={view.restHidden}><span>Pause</span> <b id="restClock">{live.restClock}</b></div>
    <button
      id="settingsToggle"
      aria-expanded={String(settingsOpen)}
      aria-controls="settings"
      disabled={view.settingsToggleDisabled}
      onclick={() => (settingsOpen = !settingsOpen)}
    >
      <svg viewBox="0 0 24 24">
        <path d="M3 7h10m4 0h4M3 17h4m4 0h10" />
        <circle cx="15" cy="7" r="2" />
        <circle cx="9" cy="17" r="2" /></svg
      >Einstellungen
    </button>
  </div>
</div>
<div class="tools" id="settings" hidden={!settingsOpen}>
  <label
    >Größe (cm)<input
      id="height"
      type="number"
      min="90"
      max="240"
      step="1"
      placeholder="Optional"
      disabled={view.controlsDisabled}
      bind:value={height}
      bind:this={heightInput}
      oninput={() => {
        source.scale = null;
        ui();
        message();
      }}
  /></label>
  <label
    >Seite<select
      id="side"
      bind:value={side}
      disabled={view.controlsDisabled}
      onchange={(e) => {
        side = e.currentTarget.value;
        exerciseChanged();
      }}
    >
      <option value="auto">Automatisch</option>
      <option value="0">Links</option>
      <option value="1">Rechts</option>
    </select></label
  >
  <label
    >Bildformat<select
      id="format"
      bind:value={format}
      disabled={view.controlsDisabled}
      onchange={(e) => {
        format = e.currentTarget.value;
        formatChanged();
      }}
    >
      <option value="original">Original · ganzes Bild</option>
      <option value="portrait">9:16 · Zuschnitt</option>
      <option value="left">↶ 90° links</option>
      <option value="right">↷ 90° rechts</option>
    </select></label
  >
  <label class="wide"
    >Kamera<select
      id="camera"
      bind:value={cameraChoice}
      disabled={view.controlsDisabled}
      onchange={(e) => {
        cameraChoice = e.currentTarget.value;
        cameraChanged();
      }}
    >
      <option value="rtsp">IP-Kamera · RTSP</option>
      <option value="">Standardkamera</option>
      {#each devices as device (device.id)}<option value={device.id}>{device.label}</option>{/each}
    </select></label
  >
  <button id="scale" disabled={view.scaleDisabled} onclick={scale}>{view.scale}</button>
</div>
<div id="sourceInfo" hidden={view.sourceInfoHidden}>
  <button id="askPortrait" hidden={view.askPortraitHidden} disabled={askingPortrait} onclick={askPortrait}>720 × 1280 anfragen</button
  ><span id="sourceLabel">{view.sourceLabel}</span><button
    id="whole"
    hidden={view.wholeHidden}
    onclick={() => {
      format = 'original';
      formatChanged();
    }}>{view.whole}</button
  >
</div>
<div id="message" role="alert" hidden={!notice}>{notice}</div>
<section id="screen" class:portrait={view.portrait} style:--ratio={view.ratio}>
  <CameraPanel
    bind:this={camera}
    bind:video
    bind:focused
    {live}
    standbyHidden={view.standbyHidden}
    standbyHint={view.standbyHint}
    connectText={view.connect}
    connectPrimary={view.connectPrimary}
    webcamHidden={view.webcamHidden}
    noticeHidden={view.noticeHidden}
    noticeHere={!view.portrait}
    onConnect={() => (source.stream || flow.mode === 'loading' ? disconnect() : connect())}
    onWebcam={() => {
      if (cameraChoice === 'rtsp') cameraChoice = '';
      connect();
    }}
    onResize={videoResized}
  />
  <SetPanel
    bind:this={setPanel}
    bind:chart
    bind:weight
    bind:exercise
    {choices}
    {texts}
    {phases}
    {live}
    {view}
    {focused}
    {weightMax}
    {weightLabel}
    noticeHere={view.portrait}
    onExercise={(value) => {
      exercise = value;
      exerciseChanged(true);
    }}
    onTune={() => (flow.mode === 'learn' ? endLesson() : openPersonal())}
    onFocus={toggleFocus}
    onStopCamera={disconnect}
    onStart={start}
    onReviewQuick={onReviewOpen}
    onStep={stepWeight}
  />
</section>
<div class="tip">
  <svg viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5m0-9v1" />
  </svg>
  <p id="guide">{texts.guide}</p>
</div>
<ReportPanel
  {sets}
  bind:selected={selectedSet}
  shown={reportShown && sets.length > 0}
  correctDisabled={view.correctDisabled}
  reviewDisabled={view.reviewDisabled}
  onCorrect={correct}
  onExport={() => downloadCsv(sets)}
  {onReviewOpen}
/>
<PlanPanel
  title={choices.title}
  rows={view.rows}
  progress={view.progress}
  next={view.next}
  busy={view.planBusy}
  onSelect={selectExercise}
  onAssign={assignProfile}
/>
<details>
  <summary>Kamera aufstellen und Training starten</summary>
  <p>
    Wähle „IP-Kamera“ für einen Netzwerkstream oder „Webcam“ für eine lokale Kamera. Unter
    „Einstellungen“ kannst du Gerät, Bildformat, Größe und Seite einstellen.
  </p>
  <p>
    „Original“ zeigt den gesamten Stream. Für ein unbeschnittenes Hochformat die Kamera seitlich
    aufstellen und das Bild um 90° drehen. „9:16 · Zuschnitt“ entfernt dagegen die Seiten eines
    Querbilds.
  </p>
  <ol>
    <li>
      Kamera stabil aufstellen und den Bildausschnitt während des Satzes beibehalten. Nur eine
      Person im Bild. Übung wählen und Ausrichtung vor der Kalibrierung prüfen.
    </li>
    <li>
      Prüfe, ob die grünen Linien auf der richtigen Körperseite liegen. Links und rechts
      beziehen sich auf die trainierende Person. Bei einer falschen Zuordnung die Seite manuell
      wählen.
    </li>
    <li>
      Optional die Körpergröße eingeben und „Maßstab in cm“ drücken. In derselben Entfernung wie
      beim Training aufrecht stehen, vom Kopf bis zu den Füßen im Bild. Die App schätzt den
      Maßstab aus Augenhöhe und Fersenposition. Nach einem Kamerawechsel, Zoom oder
      Standortwechsel erneut kalibrieren.
    </li>
    <li>
      Unter „Bewegungsprofil · Kalibrieren“ kannst du drei Wiederholungen vormachen oder die
      Zielposition drei Sekunden halten. „Übernehmen“ speichert deine persönlichen Werte für
      diese Übung und Seitenwahl auf dem RepLens-Server.
    </li>
    <li>
      „Satz starten“ drücken, in Position gehen und die Startposition kurz halten. Mit „Satz
      beenden“ oder der Leertaste auswerten. RepLens speichert abgeschlossene Sätze als Entwurf.
      Warte vor dem Neuladen auf „Entwurf gespeichert“.
    </li>
  </ol>
</details>
<details>
  <summary>Was wird gemessen?</summary>
  <p id="limits">{texts.limits}</p>
  <p>
    Bei Planks, Seitstütz und statischem Seitheben wird die Zeit im Zielbereich summiert. Bei
    Liegestützen zeigt die gestrichelte Linie die Senkrechte im Bild. Die Auswertung misst den
    Unterarm am tiefsten erkannten Punkt jeder Wiederholung. Beim Crunch wird die Änderung der
    Rumpfneigung gegenüber der liegenden Position gezählt. Die Dauer der beiden Phasen reicht
    vom Verlassen des Startbereichs bis zum größten Ausschlag und von dort zurück in den
    Startbereich. Kurze Haltephasen können in die Zeiten einfließen. Die Kurve zeigt den
    geglätteten Gelenkwinkel in der Bildebene.
  </p>
  <p>
    Der Weg ist der geschätzte vertikale Ausschlag des angegebenen Körperpunkts. Perspektive,
    Verdeckung und Abstand zur Kamera beeinflussen alle Werte. Die App erkennt weder Gewicht
    noch Hantelposition. Die Zählschwellen sind technische Heuristiken und keine
    Bewegungsvorgaben oder Bewertung der Übungsausführung.
  </p>
  <p>
    Die Kamera bleibt während der Auswertung für den nächsten Satz an, bis du sie ausschaltest.
    RepLens verarbeitet das Bild lokal, ohne Ton oder Videoaufzeichnung. „Kamera aus“ beendet
    den Empfang. Die Aufnahmeeinstellungen der Kamera bleiben unverändert.
  </p>
</details>
<details>
  <summary>Technik und Lizenz</summary>
  <p>
    Inspiriert von
    <a href="https://arshmankhalid.com/claude-workout/" target="_blank" rel="noopener noreferrer"
      >AI Form Check von Arshman Khalid</a
    >. Verwendet Google MediaPipe Tasks Vision 0.10.22-rc.20250304 und Pose Landmarker Lite
    (float16, Version 1). Copyright The MediaPipe Authors. Bibliothek und Modell werden lokal
    geladen.
  </p>
  <p><a href="./vendor/LICENSE.txt" target="_blank" rel="noopener">Apache-Lizenz 2.0</a></p>
</details>
