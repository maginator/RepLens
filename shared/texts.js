// Display texts built from exercise profiles and set state. No DOM access.
import { num, sec, deg } from './format.js'
import { exercises, angleName, plank, torso, isTimed } from './exercises.js'
import { slotName } from './plans.js'
import { t, csvFormat } from './i18n.js'

export function time(seconds) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)].map((n) => String(n).padStart(2, '0')).join(':')
}

// How the exercise is measured and counted, for the limits note under the camera.
export function limitsText(id, e) {
  const params = { start: e.start, end: e.end, name: e.name, joint: angleName(e) }
  if (e.joints === torso) return t('texts.limits.torso', params)
  if (id === 'raiseHold') return t('texts.limits.raiseHold', params)
  if (e.joints === plank) return t('texts.limits.plank', params)
  return t(e.start > e.end ? 'texts.limits.down' : 'texts.limits.up', params)
}

// Texts of the live panel for profile id with exercise e, keyed by element id.
export function exerciseTexts(id, e) {
  return {
    countLabel: t(isTimed(id) ? 'texts.countHold' : 'texts.countReps'),
    title: e.name,
    joint: angleName(e),
    chartLabel:
      e.joints === torso
        ? t('texts.chartTorso')
        : e.joints === plank
          ? t('texts.chartPlank')
          : t('texts.chartAngle', { joint: angleName(e) }),
    guide: e.guide,
    limits: limitsText(id, e),
    first: e.first,
    second: e.second,
    pathlabel: t('texts.path', { name: e.pathName }),
  }
}

// Labels of the phase strip; the live phase number is the 1-based index.
export function phaseLabels(id, e) {
  return isTimed(id)
    ? [t('texts.phase.ready'), t('texts.phase.hold'), t('texts.phase.pause'), t('texts.phase.goal')]
    : [t('texts.phase.start'), e.first, t('texts.phase.turn'), e.second]
}

export function tuneLabel(mode, id, e, personal) {
  return mode === 'learn'
    ? t('texts.tune.cancel')
    : personal
      ? t(isTimed(id) ? 'texts.tune.personalHold' : 'texts.tune.personalReps', { start: e.start, end: e.end })
      : t('texts.tune.calibrate')
}

// Cue while a repetition set runs, by counter stage.
export function repCue(id, e, stage) {
  return [
    t(
      e.joints === torso
        ? 'texts.cue.lie'
        : e.start < e.end
          ? id === 'raise'
            ? 'texts.cue.armDown'
            : 'texts.cue.bent'
          : 'texts.cue.straight',
    ),
    t('texts.cue.start'),
    e.first,
    t('texts.cue.turn'),
    e.second,
  ][stage]
}

// Cue while a hold runs: held seconds against the target, good if in range now.
export function holdCue(id, e, held, seconds, good) {
  return held >= seconds
    ? t('texts.hold.reached', { seconds })
    : good
      ? t('texts.hold.running')
      : id === 'raiseHold'
        ? t('texts.hold.raisePause', { start: e.start, end: e.end })
        : t('texts.hold.paused')
}

export function loadLabel(unit, slot) {
  const key = slot?.dbLoad === 'each' ? 'each' : slot?.dbLoad === 'total' ? 'total' : 'plain'
  return t('texts.load.' + key, { unit })
}

// Texts of the personal profile dialog, keyed by element id.
// result: fresh measurement to review, saved: stored values, choice: side selector value.
export function personalTexts({ id, e, choice, result, saved, connected }) {
  const timed = isTimed(id)
  const sideName = t('personal.side.' + { auto: 'auto', 0: 'left', 1: 'right' }[choice])
  const values = saved || { start: e.start, end: e.end }
  const range = { start: deg(values.start), end: deg(values.end) }
  const summary = t(timed ? 'personal.holdRange' : 'personal.thresholds', range)
  const dominant = saved?.dominant
  const kind = t('personal.kind.' + (result ? 'proposal' : saved ? 'personal' : 'standard'))
  const extra = saved
    ? timed
      ? t('personal.heldThree')
      : t('personal.repsThree', { from: deg(saved.from), to: deg(saved.to), tempo: sec(saved.tempo) })
    : null
  return {
    personalName: e.name,
    personalProfile: t('personal.profile', { name: exercises[id].name, joint: angleName(e), side: sideName }),
    personalHeading: t(result ? 'personal.headingResult' : 'personal.heading'),
    personalValues: [kind, summary, extra].filter(Boolean).join(' · '),
    personalHow: result
      ? t('personal.howResult')
      : e.guide + ' ' + t(timed ? 'personal.howHold' : 'personal.howReps'),
    personalNote: result
      ? (dominant ? t('personal.dominant', { name: dominant.name, range: deg(dominant.range) }) : '') +
        t('personal.otherAngle')
      : !connected
        ? t('personal.connectFirst')
        : t('personal.startsIn'),
    learn: t(result ? 'personal.repeat' : 'personal.start'),
  }
}

const HEADERS = [
  'set', 'exercise', 'side', 'planned', 'weight', 'weightUnit', 'duration', 'total', 'unit', 'detected',
  'rep', 'phase1', 'time1', 'phase2', 'time2', 'min', 'max', 'point', 'path', 'forearm',
]

// Rows of the CSV export: header, then one row per repetition or per set without any.
// Numbers use the decimal mark of the active language's CSV format.
export function csvRows(sets) {
  const { decimal } = csvFormat()
  const dec = (x) => String(x ?? '').replace('.', decimal)
  const one = (x) => x.toFixed(1).replace('.', decimal)
  const rows = [HEADERS.map((key) => t('csv.head.' + key))]
  sets.forEach((r, i) => {
    const v = exercises[r.id],
      base = [
        i + 1,
        r.slot ? slotName(r.slot) || v.name : v.name,
        r.side === null ? '' : t(r.side ? 'csv.right' : 'csv.left'),
        r.slot?.load || '',
        dec(r.weight),
        r.unit,
        one(r.duration),
        dec(r.count),
        t(isTimed(r.id) ? 'csv.seconds' : 'csv.reps'),
        dec(r.detected),
      ]
    if (!r.reps.length) rows.push(base.concat(Array(10).fill('')))
    else
      r.reps.forEach((b, j) =>
        rows.push(
          base.concat([
            j + 1,
            v.first,
            one(b.first),
            v.second,
            one(b.second),
            Math.round(b.min),
            Math.round(b.max),
            v.pathName,
            b.path === null ? '' : one(b.path),
            Number.isFinite(b.forearm) ? Math.round(b.forearm) : '',
          ]),
        ),
      )
  })
  return rows
}

// CSV with BOM for spreadsheet apps, separated as the active language's spreadsheets expect.
// Cells that could start a formula get a quote.
export function csvText(rows) {
  const { separator } = csvFormat()
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((value) => {
            const text = String(value)
            return '"' + (/^[\s]*[=+@-]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"'
          })
          .join(separator),
      )
      .join('\r\n')
  )
}
