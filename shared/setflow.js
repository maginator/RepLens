import { Counter, quality } from './motion.js'
import { HoldClock } from './calibration.js'
import { exercises } from './exercises.js'

// Modes in which the camera loop owns the screen and the controls are locked.
export const busyModes = ['run', 'count', 'calibrate', 'learn']

// State of the set in progress: what the camera loop is doing (mode), which exercise
// it counts, its timing and the tracked body side. app.js holds one instance.
// mode: off | loading | preview | count | run | done | learn | calibrate
export class SetFlow {
  mode = 'off'
  exercise = null // profile copy with personal thresholds and the plan's name
  settings = null // personalSettings() for the selected exercise and side choice
  lesson = null // Lesson while a personal profile is measured
  measured = null // lesson result shown in the personal dialog
  counter = null
  holdClock = new HoldClock()
  side = null // tracked side: 0 left, 1 right, null not chosen yet
  started = 0 // start of the running set, seconds on the page clock
  deadline = 0 // end of countdown, lesson countdown or scale calibration
  seen = -10 // last time all joints were visible
  baseline = [] // [t, angle] while the resting torso angle is captured
  rest = null // resting torso angle
  traces = [] // [elapsed, angle] for the chart, last 12 s
  points = [] // body spans collected while calibrating the scale
  lastEnd = null // end of the last set, for the rest clock
  get active() {
    return busyModes.includes(this.mode)
  }
  // New exercise or side: counting starts from scratch.
  prepare(exercise, settings) {
    this.exercise = exercise
    this.settings = settings
    this.counter = new Counter(exercise)
    this.traces = []
    this.side = null
    this.seen = -10
  }
  // Countdown over: the set runs from t.
  begin(t) {
    this.mode = 'run'
    this.started = t
    this.holdClock = new HoldClock()
    this.baseline = []
    this.rest = null
    this.seen = -10
  }
  trace(t, a) {
    this.traces.push([t, a])
    while (this.traces.length && this.traces[0][0] < t - 12) this.traces.shift()
  }
  // Torso exercises count the change from the resting angle. Returns null while
  // the first 0.8 s of the set are used to capture that angle.
  relative(t, a) {
    if (this.rest === null) {
      this.baseline.push([t, a])
      if (t - this.baseline[0][0] < 0.8) return null
      this.rest = this.baseline.map((v) => v[1]).sort((x, y) => x - y)[
        Math.floor(this.baseline.length / 2)
      ]
    }
    return Math.max(0, a - this.rest)
  }
}

// Profile copy used for counting: personal thresholds and the plan's exercise name.
export function exerciseFor(id, item, personal) {
  const e = { ...exercises[id] }
  if (personal) {
    e.start = personal.start
    e.end = personal.end
  }
  if (item) e.name = item.name
  return e
}

// Side to track for landmarks p at time t. choice is the side selector: 'auto', '0' or '1'.
// Automatic choice switches to a clearly better visible side, but not while a lesson
// or a set is already measuring.
export function pickSide(choice, p, flow, t) {
  const e = flow.exercise,
    best = quality(p, e, 1) > quality(p, e, 0) ? 1 : 0
  if (choice !== 'auto') return Number(choice)
  const better = () => quality(p, e, flow.side) + 0.15 < quality(p, e, best)
  const { mode } = flow
  if (
    flow.side === null ||
    (mode === 'learn' && (t < flow.deadline || flow.lesson.last === null) && better()) ||
    (mode !== 'learn' && mode !== 'run' && better()) ||
    (mode === 'run' &&
      !flow.holdClock.seconds &&
      flow.counter.stage < 2 &&
      t - flow.seen > 1 &&
      flow.counter.reps.length === 0)
  )
    return best
  return flow.side
}
