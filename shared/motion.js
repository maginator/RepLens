const clamp = (x, l, h) => Math.max(l, Math.min(h, x))
function angle(a, b, c) {
  const u = Math.atan2(a.y - b.y, a.x - b.x),
    v = Math.atan2(c.y - b.y, c.x - b.x)
  return (Math.acos(clamp(Math.cos(u - v), -1, 1)) * 180) / Math.PI
}
function quality(p, e, s) {
  return Math.min(
    ...e.joints.map((i) => {
      const q = p?.[i + s]
      return q && q.x >= 0 && q.y >= 0 && q.x <= 1 && q.y <= 1 ? (q.visibility ?? 1) : 0
    }),
  )
}
class Counter {
  constructor(e) {
    this.e = e
    this.reps = []
    this.lost = 0
    this.clear()
  }
  clear() {
    this.stage = 0
    this.last = null
    this.ready = null
    this.values = []
    this.peak = 0
    this.smooth = null
  }
  sample(t, degrees, y, forearm = null) {
    if (this.last !== null && t - this.last > 0.45) {
      if (this.stage > 1) this.lost++
      this.clear()
    }
    if (!Number.isFinite(degrees)) return
    const dt = this.last === null ? 1 : Math.max(0, t - this.last)
    const a = (this.smooth =
      this.smooth === null
        ? degrees
        : this.smooth + (degrees - this.smooth) * (1 - Math.exp(-dt / 0.065)))
    this.last = t
    const { start, end } = this.e,
      f = (a - start) / (end - start)
    const item = { t, a, y, forearm }
    if (!this.stage) {
      if (f <= 0) {
        this.ready ??= t
        if (t - this.ready >= 0.12) this.stage = 1
      } else this.ready = null
    }
    if (this.stage === 1) {
      if (f <= 0) this.base = item
      if (f > 0.08) {
        this.stage = 2
        this.begin = this.base && t - this.base.t < 0.8 ? this.base : item
        this.values = [this.begin]
        this.peak = 0
      }
    }
    if (this.stage > 1) {
      this.values.push(item)
      if (f > this.peak) {
        this.peak = f
        this.apex = item
      }
      if (this.stage === 2 && f >= 1) this.stage = 3
      if (this.stage === 3 && this.peak - f > 0.1) this.stage = 4
      if (f <= 0) {
        if (this.stage === 4 && this.apex.t - this.begin.t >= 0.16 && t - this.apex.t >= 0.16) {
          const valid = this.values.filter((v) => Number.isFinite(v.y)).map((v) => v.y)
          const atBottom = this.values
            .filter((v) => Number.isFinite(v.forearm) && Math.abs(v.t - this.apex.t) <= 0.12)
            .map((v) => v.forearm)
            .sort((a, b) => a - b)
          this.reps.push({
            forearm: atBottom[Math.floor(atBottom.length / 2)] ?? null,
            first: this.apex.t - this.begin.t,
            second: t - this.apex.t,
            min: Math.min(...this.values.map((v) => v.a)),
            max: Math.max(...this.values.map((v) => v.a)),
            path:
              valid.length >= 0.85 * this.values.length
                ? Math.max(...valid) - Math.min(...valid)
                : null,
          })
        }
        this.stage = 1
        this.base = item
        this.values = []
      }
      if (this.values.length > 3000) this.clear()
    }
    return a
  }
}

export { Counter, angle, quality }
