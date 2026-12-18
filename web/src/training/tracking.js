import { visible } from '../lib/drawing.js';
import { angle, quality } from '../../../shared/motion.js';
import { validHold, tilt, jointSample } from '../../../shared/calibration.js';
import { plank, torso, isTimed } from '../../../shared/exercises.js';
import { pickSide } from '../../../shared/setflow.js';
import { num, sec, deg } from '../../../shared/format.js';
import { time, repCue, holdCue } from '../../../shared/texts.js';

export function createTracker({ flow, source, live, profile, target, height, drawChart, message, ui, endLesson }) {
  function show(a, phase, t) {
    live.degrees = Number.isFinite(a) ? deg(a) : '–';
    live.total = String(
      isTimed(profile()) ? num(flow.mode === 'run' ? flow.holdClock.seconds : 0) : flow.counter.reps.length,
    );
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
        flow.points[Math.floor(0.85 * flow.points.length)] - flow.points[Math.floor(0.15 * flow.points.length)] <
          0.055 * mid
      ) {
        source.scale = Number(height()) / mid;
        message('Maßstab geschätzt. Stativ, Entfernung und Zoom beibehalten.');
      } else message('Kalibrierung fehlgeschlagen. Kopf und beide Füße sichtbar halten und still stehen.');
      flow.mode = 'preview';
      ui();
    } else live.cue = 'Aufrecht stehen · Kopf und Füße sichtbar · ' + Math.ceil(flow.deadline - t) + ' s';
  }

  function track(p, t, w, h, camera, side) {
    if (flow.mode === 'calibrate') calibrate(p, t);
    const e = flow.exercise,
      id = profile();
    flow.side = pickSide(side, p, flow, t);
    const s = flow.side;
    const ok = quality(p, e, s) > 0.53;
    camera.overlay(e, ok ? p : null, s, w, h, id);
    const forearm =
      ok && id === 'push'
        ? tilt({ x: p[13 + s].x * w, y: p[13 + s].y * h }, { x: p[15 + s].x * w, y: p[15 + s].y * h })
        : null;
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
    let a =
      e.joints === torso
        ? (Math.atan2(pts[1].y - pts[0].y, Math.abs(pts[1].x - pts[0].x)) * 180) / Math.PI
        : angle(...pts);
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
      const seconds = target() || 25;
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

  return { track, show };
}
