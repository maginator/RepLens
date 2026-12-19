import { isTimed } from '../../../shared/exercises.js';
import { t } from '../../../shared/i18n.js';

export function recordSet({ id, slot, plan, flow, side, weight, scale, loadKey, index, now, end = Date.now() }) {
  const duration = Math.max(0, now - flow.started);
  const r = {
    id,
    slot,
    band: [flow.exercise.start, flow.exercise.end],
    planKey: plan.key,
    planTitle: plan.title,
    loadKey,
    unit: plan.unit(slot),
    weight: weight == null || !Number.isFinite(weight) ? null : weight,
    end,
    start: end - Math.round(1000 * duration),
    side: flow.side ?? (side === 'auto' ? null : Number(side)),
    duration,
    reps: flow.counter.reps,
    lost: flow.counter.lost,
    count: isTimed(id) ? Math.floor(flow.holdClock.seconds * 10) / 10 : flow.counter.reps.length,
    scale: !!scale,
    tracking: flow.seen >= flow.started,
  };
  r.detected = r.count;
  r.include = r.count > 0;
  r.label =
    '#' + (index + 1) + ' · ' + flow.exercise.name + (flow.side === null ? '' : ' · ' + t(flow.side ? 'side.rightLabel' : 'side.leftLabel'));
  return r;
}
