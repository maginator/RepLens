<script>
  // Training screen, ported from public/app.js. It owns the set in progress (SetFlow), the
  // plan (PlanState), the camera source and the animation loop. The plain objects flow, plan
  // and source are not reactive; ui() bumps tick after they change, like the old ui() call.
  import { onMount, onDestroy } from 'svelte';
  import { api } from '../lib/api.js';
  import { session } from '../lib/session.svelte.js';
  import { readCamera } from '../lib/stream.js';
  import { loadPose } from '../lib/pose.js';
  import { visible, drawGraph } from '../lib/drawing.js';
  import { frameGeometry, requestPortrait } from '../../../shared/camera.js';
  import { angle, quality } from '../../../shared/motion.js';
  import { Lesson, validHold, tilt, jointSample } from '../../../shared/calibration.js';
  import { changeMapping, personalSettings } from '../../../shared/preferences.js';
  import { exercises, plank, torso, isTimed } from '../../../shared/exercises.js';
  import { SetFlow, exerciseFor, pickSide } from '../../../shared/setflow.js';
  import { PlanState, slotResult, progressText } from '../../../shared/planstate.js';
  import { num, sec, deg } from '../../../shared/format.js';
  import {
    time,
    exerciseTexts,
    phaseLabels,
    tuneLabel,
    repCue,
    holdCue,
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
  let { header, sets, finished = false, onReviewOpen = () => {} } = $props();

  const flow = new SetFlow(); // set in progress: mode, exercise, timing, side
  const plan = new PlanState(); // plan in use and imported openGym data
  // Camera and pose model. token invalidates callbacks of an older connection.
  const source = {
    pose: null,
    stream: null,
    receiver: null, // AbortController of the IP camera stream
    token: 0,
    videoTime: -1,
    lastProcess: 0,
    wake: null,
    scale: null, // cm per normalised image height, from the scale calibration
  };
  const now = () => performance.now() / 1000;
  let shownLoad = ''; // loadKey() whose weight is in the weight field

  let tick = $state(0);
  let exercise = $state(plan.slots[0].key);
  let side = $state('auto');
  let format = $state('original');
  let cameraChoice = $state('rtsp');
  let devices = $state([]);
  let height = $state(null);
  let weight = $state(null);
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
  let reportShown = $state(false);
  let selectedSet = $state(0);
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

  function show(a, phase, t) {
    live.degrees = Number.isFinite(a) ? deg(a) : '–';
    live.total = String(isTimed(profile()) ? num(flow.mode === 'run' ? flow.holdClock.seconds : 0) : flow.counter.reps.length);
    live.clock = time(t);
    live.phase = phase;
    const last = flow.counter.reps.at(-1);
    live.a = last ? sec(last.first) : '–';
    live.b = last ? sec(last.second) : '–';
    live.path = last?.path != null ? '≈ ' + Math.round(last.path) + ' cm' : '–';
    live.tempoHidden = isTimed(profile());
    live.last = source.scale ? 'Letzte Wiederholung · Weg geschätzt' : 'Letzte Wiederholung · für cm kalibrieren';
  }

  function graphPoint(t, a) {
    flow.trace(t, a);
    drawChart(t);
  }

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
    show(null, 0, 0);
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
    if (!(await stored)) message('Browserspeicher nicht verfügbar. Zuordnung gilt nur für diesen Tab.');
  }

  function applyRoutine(routine) {
    plan.apply(routine);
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

  function startReceiver(key) {
    const controller = new AbortController();
    source.receiver = controller;
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d', { alpha: false });
    const feed = { canvas, serial: 0, protocol: ipCamera.secure ? 'RTSPS' : 'RTSP' };
    return new Promise((resolve, reject) => {
      controller.signal.addEventListener('abort', () => reject(Error('Abgebrochen')), { once: true });
      readCamera(ipCamera.id, controller.signal, (bitmap) => {
        const resized = canvas.width !== bitmap.width || canvas.height !== bitmap.height;
        if (resized) {
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
        }
        ctx.drawImage(bitmap, 0, 0);
        feed.serial++;
        if (feed.serial === 1) resolve(feed);
        else if (resized) imageResized();
      }).catch((err) => {
        if (key !== source.token) return;
        if (!feed.serial) reject(err);
        else {
          disconnect();
          message('RTSP-Verbindung unterbrochen. Bitte neu verbinden.');
        }
      });
    });
  }

  function disconnect() {
    source.token++;
    if (flow.mode === 'run') finish();
    flow.lesson = null;
    personalOpen = false;
    source.receiver?.abort();
    source.receiver = null;
    flow.mode = 'off';
    source.stream?.getTracks?.().forEach((tr) => tr.stop());
    source.stream = null;
    camera?.reset();
    dims = { w: 0, h: 0 };
    source.scale = null;
    source.videoTime = -1;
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
        ? startReceiver(key)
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

  // Scale calibration: eye height and heels over a few seconds of standing still.
  function calibrate(p, t) {
    const eye = [p?.[2], p?.[5]].filter(visible),
      feet = [p?.[29], p?.[30]].filter(visible);
    if (eye.length && feet.length && t > flow.deadline - 3) {
      const top = Math.min(...eye.map((q) => q.y)),
        bottom = Math.max(...feet.map((q) => q.y)),
        span = (bottom - top) / 0.93;
      if (span > 0.34 && top >= span * 0.055 && bottom < 0.999) flow.points.push(span);
    }
    if (t >= flow.deadline) {
      flow.points.sort((a, b) => a - b);
      const mid = flow.points[Math.floor(flow.points.length / 2)];
      if (
        flow.points.length >= 8 &&
        flow.points[Math.floor(0.85 * flow.points.length)] - flow.points[Math.floor(0.15 * flow.points.length)] < 0.055 * mid
      ) {
        source.scale = Number(height) / mid;
        message('Maßstab geschätzt. Stativ, Entfernung und Zoom beibehalten.');
      } else message('Kalibrierung fehlgeschlagen. Kopf und beide Füße sichtbar halten und still stehen.');
      flow.mode = 'preview';
      ui();
    } else live.cue = 'Aufrecht stehen · Kopf und Füße sichtbar · ' + Math.ceil(flow.deadline - t) + ' s';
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
    if (!(await stored)) message('Browserspeicher nicht verfügbar. Änderung gilt nur für diesen Tab.');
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

  function track(p, t, w, h) {
    if (flow.mode === 'calibrate') calibrate(p, t);
    const e = flow.exercise,
      id = profile();
    flow.side = pickSide(side, p, flow, t);
    const s = flow.side;
    const ok = quality(p, e, s) > 0.53;
    camera.overlay(e, ok ? p : null, s, w, h, id);
    const forearm =
      ok && id === 'push' ? tilt({ x: p[13 + s].x * w, y: p[13 + s].y * h }, { x: p[15 + s].x * w, y: p[15 + s].y * h }) : null;
    if (id === 'push' && flow.mode !== 'done') live.inclination = Number.isFinite(forearm) ? deg(forearm) : '–';
    if (flow.mode === 'learn' && t < flow.deadline) return;
    if (flow.mode === 'count' || flow.mode === 'calibrate') return;
    const elapsed = t - flow.started;
    if (!ok) {
      flow.holdClock.sample(t, false);
      if (flow.mode === 'learn') {
        flow.lesson.sample(t, NaN);
        live.total = (isTimed(id) ? '0' : flow.lesson.cycles.length) + ' / 3';
      }
      if (flow.mode === 'run') {
        flow.counter.sample(elapsed, NaN, null);
        live.clock = time(elapsed);
        drawChart(elapsed);
      }
      if (flow.mode !== 'done' && t - flow.seen > 0.45) {
        live.cue = 'Gelenke verdeckt · Bildausschnitt prüfen';
        live.degrees = '–';
        live.phase = 0;
      }
      return;
    }
    flow.seen = t;
    const pts = e.joints.map((i) => ({ x: p[i + s].x * w, y: p[i + s].y * h })),
      ref = p[e.pathJoint + s];
    let a = e.joints === torso ? (Math.atan2(pts[1].y - pts[0].y, Math.abs(pts[1].x - pts[0].x)) * 180) / Math.PI : angle(...pts);
    const incline = e.joints === plank ? 90 - tilt(pts[0], pts[2]) : null;
    if (flow.mode === 'preview' && isTimed(id)) {
      live.degrees = deg(a);
      const within = validHold(id, a, { start: e.start, end: e.end }, incline);
      live.cue = within ? 'Im Zielbereich · Bereit' : 'Zielbereich ' + e.start + '–' + e.end + '°';
      return;
    }
    if (flow.mode === 'done') return;
    live.tag = '● ' + (s ? 'RECHTS' : 'LINKS') + ' · ' + (flow.mode === 'run' ? 'LIVE' : 'KAMERA AN');
    if (flow.mode === 'learn') {
      flow.lesson.sample(t, a, incline, isTimed(id) ? null : jointSample(p, s, w, h));
      live.degrees = deg(a);
      live.cue = flow.lesson.cue;
      live.total = isTimed(id) ? num(flow.lesson.seconds) : flow.lesson.cycles.length + ' / 3';
      if (flow.lesson.result) endLesson(flow.lesson.result);
      return;
    }
    if (flow.mode !== 'run') {
      if (flow.mode === 'preview') live.degrees = deg(a);
      live.cue = 'Gelenke erkannt · Bereit';
      return;
    }
    if (isTimed(id)) {
      const seconds = selectedSlot()?.max || 25;
      const good = validHold(id, a, { start: e.start, end: e.end }, incline);
      const held = flow.holdClock.sample(t, good);
      show(a, held >= seconds ? 4 : good ? 2 : 3, elapsed);
      graphPoint(elapsed, a);
      live.cue = holdCue(id, e, held, seconds, good);
      return;
    }
    if (e.joints === torso) {
      if (flow.rest === null) live.cue = 'Ausgangslage erfassen · kurz liegen bleiben';
      a = flow.relative(t, a);
      if (a === null) return;
    }
    const smooth = flow.counter.sample(elapsed, a, source.scale && visible(ref) ? ref.y * source.scale : null, forearm);
    show(smooth, flow.counter.stage, elapsed);
    graphPoint(elapsed, smooth);
    live.cue = repCue(id, e, flow.counter.stage);
  }

  function finish() {
    const id = profile(),
      slot = selectedSlot();
    const r = {
      id,
      slot,
      band: [flow.exercise.start, flow.exercise.end],
      planKey: plan.key,
      planTitle: plan.title,
      loadKey: loadKey(),
      unit: plan.unit(slot),
      weight: weight == null || !Number.isFinite(weight) ? null : weight,
      end: Date.now(),
      start: Date.now() - Math.round(1000 * (now() - flow.started)),
      side: flow.side ?? (side === 'auto' ? null : Number(side)),
      duration: Math.max(0, now() - flow.started),
      reps: flow.counter.reps,
      lost: flow.counter.lost,
      count: isTimed(id) ? Math.floor(flow.holdClock.seconds * 10) / 10 : flow.counter.reps.length,
      scale: !!source.scale,
      tracking: flow.seen >= flow.started,
    };
    r.detected = r.count;
    r.include = r.count > 0;
    r.label = '#' + (sets.length + 1) + ' · ' + flow.exercise.name + (flow.side === null ? '' : flow.side ? ' · rechts' : ' · links');
    flow.lastEnd = now();
    sets.push(r);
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

  // „Neues Training“ in the review dialog: the sets are gone, the screen starts over.
  export function reset() {
    flow.lastEnd = null;
    reportShown = false;
    selectedSet = 0;
    shownLoad = '';
    exerciseChanged();
    document.getElementById('training')?.scrollIntoView();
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
    if (source.stream && source.pose && flow.mode !== 'loading' && t - source.lastProcess > 0.038) {
      try {
        const serial = source.stream.canvas ? source.stream.serial : video.currentTime;
        if ((source.stream.canvas || video.readyState >= 2) && serial !== source.videoTime) {
          source.videoTime = serial;
          source.lastProcess = t;
          const { image, width, height } = camera.grab(source.stream, format);
          const p = source.pose.detectForVideo(image, performance.now()).landmarks[0];
          track(p, t, width, height);
        } else if (t - source.lastProcess > 1) {
          const { width, height } = camera.layerSize();
          track(null, t, width, height);
          live.cue = 'Kein aktuelles Kamerabild';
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
  ui();

  onMount(() => {
    cameras();
    navigator.mediaDevices?.addEventListener('devicechange', cameras);
    frameRequest = requestAnimationFrame(loop);
    return () => navigator.mediaDevices?.removeEventListener('devicechange', cameras);
  });

  onDestroy(() => {
    destroyed = true;
    cancelAnimationFrame(frameRequest);
    // Leaving the screen mid-set (Einstellungen, Abmelden) records the set like „Kamera aus“.
    if (flow.mode === 'run') finish();
    flow.mode = 'off';
    source.token++;
    source.receiver?.abort();
    source.stream?.getTracks?.().forEach((tr) => tr.stop());
    source.pose?.close?.();
    source.wake?.release().catch(() => {});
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
      beenden“ oder der Leertaste auswerten. Vorherige Sätze bleiben bis zum Schließen oder
      Neuladen in der Liste. Sichere sie bei Bedarf als CSV.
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
