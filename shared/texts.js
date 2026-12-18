// Display texts built from exercise profiles and set state. No DOM access.
import { num, sec, deg } from './format.js'
import { exercises, angleName, plank, torso, isTimed } from './exercises.js'

export function time(t) {
  return [Math.floor(t / 60), Math.floor(t % 60)].map((n) => String(n).padStart(2, '0')).join(':')
}

// How the exercise is measured and counted, for the limits note under the camera.
export function limitsText(id, e) {
  if (e.joints === torso)
    return (
      'Gezählt wird eine Änderung der Rumpfneigung um ' +
      e.end +
      '° und eine Rückkehr auf höchstens ' +
      e.start +
      '° über der Ausgangslage.'
    )
  if (id === 'raiseHold')
    return (
      'Zeit im Bereich von ' +
      e.start +
      '° bis ' +
      e.end +
      '° zwischen Rumpf und Oberarm auf der gewählten Seite.'
    )
  if (e.joints === plank)
    return (
      'Haltezeit bei sichtbarer Schulter, Hüfte und Knöchel und einer Körperlinie ab ' +
      e.start +
      '° in annähernd waagerechter oder schräger Lage. Die Kamera kann nicht prüfen, ob der Körper abgestützt ist.'
    )
  return (
    'Für ' +
    e.name +
    ' wird der Winkel am Gelenk „' +
    angleName(e) +
    '“ verwendet. Gezählt wird nach einem Wechsel von ' +
    (e.start > e.end ? 'mindestens ' : 'höchstens ') +
    e.start +
    '° auf ' +
    (e.start > e.end ? 'höchstens ' : 'mindestens ') +
    e.end +
    '° und wieder zurück.'
  )
}

// Texts of the live panel for profile id with exercise e, keyed by element id.
export function exerciseTexts(id, e) {
  return {
    countLabel: isTimed(id) ? 'Halten · s' : 'Wiederholungen',
    title: e.name,
    joint: angleName(e),
    chartLabel:
      e.joints === torso
        ? 'Rumpfneigung Δ'
        : e.joints === plank
          ? 'Körperlinie'
          : angleName(e) + 'winkel',
    guide: e.guide,
    limits: limitsText(id, e),
    first: e.first,
    second: e.second,
    pathlabel: e.pathName + ' ↕',
  }
}

// Labels of the phase strip; the live phase number is the 1-based index.
export function phaseLabels(id, e) {
  return isTimed(id) ? ['Bereit', 'Halten', 'Pause', 'Ziel'] : ['Start', e.first, 'Wende', e.second]
}

export function tuneLabel(mode, id, e, personal) {
  return mode === 'learn'
    ? 'Messung abbrechen'
    : personal
      ? 'Persönliches Profil · ' + e.start + (isTimed(id) ? '–' : '° → ') + e.end + '°'
      : 'Bewegungsprofil · Kalibrieren'
}

// Cue while a repetition set runs, by counter stage.
export function repCue(id, e, stage) {
  return [
    e.joints === torso
      ? 'Kurz liegen bleiben'
      : e.start < e.end
        ? id === 'raise'
          ? 'Arm unten kurz halten'
          : 'Gebeugte Startposition kurz halten'
        : 'Gestreckte Startposition kurz halten',
    'Startposition erkannt',
    e.first,
    'Wendepunkt erreicht',
    e.second,
  ][stage]
}

// Cue while a hold runs: held seconds against the target, good if in range now.
export function holdCue(id, e, held, seconds, good) {
  return held >= seconds
    ? seconds + ' Sekunden erreicht'
    : good
      ? 'Zeit läuft'
      : id === 'raiseHold'
        ? 'Pause · Ziel ' + e.start + '–' + e.end + '°'
        : 'Zeit pausiert · Körperlinie prüfen'
}

export function loadLabel(unit, slot) {
  return (
    'Gewicht · ' +
    unit +
    (slot?.dbLoad === 'each' ? ' je Hantel' : slot?.dbLoad === 'total' ? ' gesamt' : '')
  )
}

// Texts of the personal profile dialog, keyed by element id.
// result: fresh measurement to review, saved: stored values, choice: side selector value.
export function personalTexts({ id, e, choice, result, saved, connected }) {
  const timed = isTimed(id)
  const sideName = { auto: 'Automatische Seite', 0: 'Links', 1: 'Rechts' }[choice]
  const values = saved || { start: e.start, end: e.end }
  const summary = timed
    ? 'Haltebereich ' + deg(values.start) + ' – ' + deg(values.end)
    : 'Zählschwellen ' + deg(values.start) + ' → ' + deg(values.end) + ' → ' + deg(values.start)
  const dominant = saved?.dominant
  return {
    personalName: e.name,
    personalProfile: exercises[id].name + ' · ' + angleName(e) + ' · ' + sideName,
    personalHeading: result ? 'Messung prüfen' : 'Bewegungsprofil',
    personalValues:
      (result ? 'Vorschlag' : saved ? 'Persönlich' : 'Standard') +
      ' · ' +
      summary +
      (saved
        ? timed
          ? ' · 3 s gehalten'
          : ' · 3 Wdh. von ' +
            deg(saved.from) +
            ' bis ' +
            deg(saved.to) +
            ' · typisches Tempo ' +
            sec(saved.tempo)
        : ''),
    personalHow: result
      ? 'Übernehmen speichert die Schwellen für diese Übung und Seitenwahl auf dem RepLens-Server. Die Messung zählt nicht als Satz.'
      : e.guide +
        ' ' +
        (timed
          ? 'Nach dem Countdown die gewünschte Position drei Sekunden ruhig halten.'
          : 'Nach dem Countdown die Startposition kurz halten. Dann drei gleichmäßige Wiederholungen mit Rückkehr zur Startposition ausführen.'),
    personalNote: result
      ? (dominant
          ? 'Größte sichtbare Winkeländerung im Bild bei ' +
            dominant.name +
            ' (ca. ' +
            deg(dominant.range) +
            '). '
          : '') + 'Bei einem anderen Kamerawinkel erneut messen.'
      : !connected
        ? 'Verbinde zuerst eine Kamera, um persönliche Werte zu messen.'
        : 'Nach 5 Sekunden beginnt die Messung. Bei einem anderen Kamerawinkel erneut messen. Es werden nur Messwerte gespeichert.',
    learn: result ? 'Wiederholen' : 'Messung starten · 5 s',
  }
}

// Rows of the CSV export: header, then one row per repetition or per set without any.
export function csvRows(sets) {
  const rows = [
    [
      'Satz',
      'Übung',
      'Seite',
      'Plangewicht',
      'Gewicht',
      'Gewichtseinheit',
      'Dauer (s)',
      'Gesamt',
      'Einheit',
      'Automatisch',
      'Wdh. Nr.',
      'Phase 1',
      'Zeit 1 (s)',
      'Phase 2',
      'Zeit 2 (s)',
      'Minimum (Grad)',
      'Maximum (Grad)',
      'Körperpunkt',
      'Vertikaler Weg ca. (cm)',
      'Unterarm zur Senkrechten unten (Grad)',
    ],
  ]
  sets.forEach((r, i) => {
    const v = exercises[r.id],
      base = [
        i + 1,
        r.slot?.name || v.name,
        r.side === null ? '' : r.side ? 'rechts' : 'links',
        r.slot?.load || '',
        String(r.weight ?? '').replace('.', ','),
        r.unit,
        num(r.duration),
        String(r.count).replace('.', ','),
        isTimed(r.id) ? 's' : 'Wdh.',
        String(r.detected).replace('.', ','),
      ]
    if (!r.reps.length) rows.push(base.concat(Array(10).fill('')))
    else
      r.reps.forEach((b, j) =>
        rows.push(
          base.concat([
            j + 1,
            v.first,
            num(b.first),
            v.second,
            num(b.second),
            Math.round(b.min),
            Math.round(b.max),
            v.pathName,
            b.path === null ? '' : num(b.path),
            Number.isFinite(b.forearm) ? Math.round(b.forearm) : '',
          ]),
        ),
      )
  })
  return rows
}

// Semicolon CSV with BOM for spreadsheet apps. Cells that could start a formula get a quote.
export function csvText(rows) {
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((value) => {
            const text = String(value)
            return '"' + (/^[\s]*[=+@-]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"'
          })
          .join(';'),
      )
      .join('\r\n')
  )
}
