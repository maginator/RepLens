import { angle, quality } from './motion.js'
import { exercises, isTimed, angleName } from './exercises.js'

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
// All angles use image pixels, never the uneven normalized x/y axes.
export function tilt(a, b) {
  const dx = Math.abs(a.x - b.x),
    dy = Math.abs(a.y - b.y)
  return Math.hypot(dx, dy) < 1 ? NaN : (Math.atan2(dx, dy) * 180) / Math.PI
}
export function validHold(id, a, band, incline) {
  return (
    a >= band.start &&
    a <= band.end &&
    (id === 'raiseHold' || incline <= (id === 'front' ? 35 : 65))
  )
}
export function isPersonal(id, value) {
  if (!value || !Object.hasOwn(exercises, id)) return false
  const { start, end, tempo, from, to } = value
  if (![start, end].every((n) => Number.isFinite(n) && n >= 0 && n <= 180)) return false
  if (isTimed(id))
    return id === 'raiseHold'
      ? start >= 30 && end <= 150 && end - start === 20
      : start >= 145 && start <= 170 && end === 180
  const sign = Math.sign(exercises[id].end - exercises[id].start)
  return (
    [from, to].every((n) => Number.isFinite(n) && n >= 0 && n <= 180) &&
    Number.isFinite(tempo) &&
    tempo >= 0.4 &&
    tempo <= 30 &&
    sign * (end - start) >= (id === 'crunch' ? 4 : 12)
  )
}
export class HoldClock {
  seconds = 0
  last = null
  sample(t, good) {
    if (good && this.last !== null && t > this.last && t - this.last < 0.45)
      this.seconds += t - this.last
    this.last = good ? t : null
    return this.seconds
  }
}

export function jointSample(points, side, w, h) {
  const result = {}
  for (const e of [exercises.curl, exercises.raise, exercises.squat, exercises.hinge]) {
    if (quality(points, e, side) < 0.6) continue
    result[angleName(e)] = angle(
      ...e.joints.map((i) => ({ x: points[i + side].x * w, y: points[i + side].y * h })),
    )
  }
  return result
}
export function largestMotion(samples) {
  if (!samples.length) return null
  let best = null
  for (const name of new Set(samples.flatMap((s) => Object.keys(s)))) {
    const values = samples
      .map((s) => s[name])
      .filter(Number.isFinite)
      .sort((a, b) => a - b)
    if (values.length < samples.length * 0.85) continue
    const range = Math.round(
      values[Math.floor(values.length * 0.95)] - values[Math.floor(values.length * 0.05)],
    )
    if (range > Math.max(10, best?.range || 0)) best = { name, range }
  }
  return best
}
export class Lesson {
  constructor(id) {
    this.id = id
    this.sign = Math.sign(exercises[id].end - exercises[id].start)
    this.small = id === 'crunch'
    this.joints = []
    this.cycles = []
    this.reset()
  }
  reset() {
    this.window = []
    this.samples = []
    this.base = null
    this.peak = null
    this.last = null
    this.seconds = 0
  }
  sample(t, a, incline, joints) {
    if (this.result) return
    if (this.last !== null && t - this.last > 0.45) this.reset()
    if (!Number.isFinite(a)) {
      this.reset()
      return
    }
    this.last = t
    if (isTimed(this.id)) {
      const arm = this.id === 'raiseHold'
      const range = arm ? { start: 40, end: 140 } : { start: 145, end: 180 }
      if (!validHold(this.id, a, range, incline)) {
        this.reset()
        return
      }
      this.samples.push({ t, a })
      const values = this.samples.map((v) => v.a)
      if (Math.max(...values) - Math.min(...values) > 16) {
        this.reset()
        return
      }
      this.seconds = t - this.samples[0].t
      if (this.seconds >= 3 && values.length >= 10) {
        const mid = Math.round(median(values))
        this.result = arm
          ? { start: mid - 10, end: mid + 10, mid }
          : { start: Math.max(145, mid - 10), end: 180, mid }
      }
      return
    }
    if (joints && this.base !== null) this.joints.push(joints)
    this.window.push(a)
    if (this.window.length > 3) this.window.shift()
    if (this.window.length < 3) return
    a = median(this.window)
    if (this.base === null) {
      this.samples.push({ a, t })
      const values = this.samples.map((v) => v.a)
      if (Math.max(...values) - Math.min(...values) > (this.small ? 4 : 8)) {
        this.samples = []
        return
      }
      if (values.length >= 5 && t - this.samples[0].t >= 0.6) {
        this.base = median(values)
        this.start = t
      }
      return
    }
    // Learn independent of the existing counter thresholds. Only accept complete returns.
    const delta = (a - this.base) * this.sign
    const min = this.small ? 9 : 24
    if (!this.peak && delta < min * 0.3) {
      this.start = t
      return
    }
    if (!this.peak || delta > this.peak.delta) this.peak = { delta, t, a }
    const peak = this.peak
    if (delta > Math.max(min * 0.2, peak.delta * 0.18)) return
    const tempo = t - this.start
    if (peak.delta >= min && peak.t - this.start >= 0.2 && t - peak.t >= 0.2 && tempo <= 30) {
      this.cycles.push({ base: this.base, range: peak.delta, tempo })
      if (this.cycles.length === 3) {
        const ranges = this.cycles.map((v) => v.range)
        const span = median(ranges)
        if (ranges.some((r) => Math.abs(r - span) > 0.3 * span)) {
          this.joints = []
          this.cycles = []
          this.retry = true
          this.reset()
          return
        }
        const from = this.small ? 0 : median(this.cycles.map((v) => v.base))
        const to = from + this.sign * span
        this.result = {
          dominant: largestMotion(this.joints),
          start: Math.round(from + 0.18 * (to - from)),
          end: Math.round(to - 0.18 * (to - from)),
          from: Math.round(from),
          to: Math.round(to),
          tempo: median(this.cycles.map((v) => v.tempo)),
        }
      }
    }
    this.peak = null
    this.start = t
  }
  get cue() {
    if (isTimed(this.id))
      return (
        (this.seconds ? 'Halten' : 'Zielposition ruhig halten') +
        ' · ' +
        this.seconds.toFixed(1).replace('.', ',') +
        ' / 3 s'
      )
    const instruction =
      this.base === null
        ? 'Startposition ruhig halten'
        : this.peak
          ? 'Bewegung beenden und zurück'
          : 'Wiederholung beginnen'
    return (
      (this.retry && !this.cycles.length ? 'Ungleichmäßig · erneut starten · ' : '') +
      instruction +
      ' · ' +
      this.cycles.length +
      ' / 3'
    )
  }
}
