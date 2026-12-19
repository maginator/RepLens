import test from 'node:test'
import assert from 'node:assert/strict'
import { exercises, isTimed } from '../shared/exercises.js'
import {
  time,
  limitsText,
  exerciseTexts,
  phaseLabels,
  tuneLabel,
  repCue,
  holdCue,
  loadLabel,
  personalTexts,
  csvRows,
  csvText,
} from '../shared/texts.js'
import { num } from '../shared/format.js'
import { initialPlan, slotName, setName } from '../shared/plans.js'
import { setLanguage } from '../shared/i18n.js'

setLanguage('de')

test('time shows minutes and seconds', () => {
  assert.equal(time(0), '00:00')
  assert.equal(time(59.9), '00:59')
  assert.equal(time(754), '12:34')
})

test('every exercise gets the full set of live panel texts', () => {
  for (const [id, e] of Object.entries(exercises)) {
    const texts = exerciseTexts(id, e)
    assert.deepEqual(Object.keys(texts), [
      'countLabel',
      'title',
      'joint',
      'chartLabel',
      'guide',
      'limits',
      'first',
      'second',
      'pathlabel',
    ])
    for (const [key, text] of Object.entries(texts)) assert.ok(text, id + ' ' + key)
    assert.equal(texts.countLabel, isTimed(id) ? 'Halten · s' : 'Wiederholungen')
    assert.equal(phaseLabels(id, e).length, 4)
  }
})

test('limits describe the counting rule of each kind of profile', () => {
  const curl = exercises.curl
  assert.equal(
    limitsText('curl', curl),
    'Für ' +
      curl.name +
      ' wird der Winkel am Gelenk „Ellbogen“ verwendet. Gezählt wird nach einem Wechsel von mindestens ' +
      curl.start +
      '° auf höchstens ' +
      curl.end +
      '° und wieder zurück.',
  )
  const raise = exercises.raise
  assert.match(limitsText('raise', raise), /von höchstens \d+° auf mindestens \d+°/)
  assert.match(limitsText('front', exercises.front), /^Haltezeit bei sichtbarer Schulter/)
  assert.match(limitsText('raiseHold', exercises.raiseHold), /^Zeit im Bereich von/)
  assert.match(limitsText('crunch', exercises.crunch), /^Gezählt wird eine Änderung der Rumpfneigung/)
  assert.equal(exerciseTexts('crunch', exercises.crunch).chartLabel, 'Rumpfneigung Δ')
  assert.equal(exerciseTexts('front', exercises.front).chartLabel, 'Körperlinie')
  assert.equal(exerciseTexts('curl', curl).chartLabel, 'Ellbogenwinkel')
})

test('phase labels, tune label and cues', () => {
  const curl = exercises.curl
  assert.deepEqual(phaseLabels('curl', curl), ['Start', curl.first, 'Wende', curl.second])
  assert.deepEqual(phaseLabels('front', exercises.front), ['Bereit', 'Halten', 'Pause', 'Ziel'])
  assert.equal(tuneLabel('learn', 'curl', curl, true), 'Messung abbrechen')
  assert.equal(tuneLabel('preview', 'curl', { ...curl, start: 140, end: 70 }, true), 'Persönliches Profil · 140° → 70°')
  assert.equal(tuneLabel('preview', 'front', { start: 160, end: 190 }, true), 'Persönliches Profil · 160–190°')
  assert.equal(tuneLabel('off', 'curl', curl, false), 'Bewegungsprofil · Kalibrieren')
  assert.equal(repCue('curl', curl, 0), 'Gestreckte Startposition kurz halten')
  assert.equal(repCue('raise', exercises.raise, 0), 'Arm unten kurz halten')
  assert.equal(repCue('crunch', exercises.crunch, 0), 'Kurz liegen bleiben')
  assert.equal(repCue('curl', curl, 2), curl.first)
  assert.equal(repCue('curl', curl, 4), curl.second)
  assert.equal(holdCue('front', exercises.front, 30, 30, true), '30 Sekunden erreicht')
  assert.equal(holdCue('front', exercises.front, 3, 30, true), 'Zeit läuft')
  assert.equal(holdCue('front', exercises.front, 3, 30, false), 'Zeit pausiert · Körperlinie prüfen')
  assert.equal(holdCue('raiseHold', { start: 80, end: 100 }, 3, 30, false), 'Pause · Ziel 80–100°')
  assert.equal(loadLabel('kg', undefined), 'Gewicht · kg')
  assert.equal(loadLabel('lb', { dbLoad: 'each' }), 'Gewicht · lb je Hantel')
  assert.equal(loadLabel('kg', { dbLoad: 'total' }), 'Gewicht · kg gesamt')
})

test('personal dialog texts for default, saved and measured profiles', () => {
  const e = { ...exercises.curl, name: 'Curl im Plan' }
  const base = { id: 'curl', e, choice: 'auto', result: null, saved: null, connected: false }
  const plain = personalTexts(base)
  assert.equal(plain.personalName, 'Curl im Plan')
  assert.equal(plain.personalProfile, exercises.curl.name + ' · Ellbogen · Automatische Seite')
  assert.equal(plain.personalHeading, 'Bewegungsprofil')
  assert.equal(
    plain.personalValues,
    'Standard · Zählschwellen ' + e.start + '° → ' + e.end + '° → ' + e.start + '°',
  )
  assert.ok(plain.personalHow.startsWith(e.guide + ' Nach dem Countdown die Startposition'))
  assert.equal(plain.personalNote, 'Verbinde zuerst eine Kamera, um persönliche Werte zu messen.')
  assert.equal(plain.learn, 'Messung starten · 5 s')
  const saved = { start: 140, end: 70, from: 150, to: 60, tempo: 2.25 }
  const personal = personalTexts({ ...base, choice: '1', saved, connected: true })
  assert.match(personal.personalProfile, / · Rechts$/)
  assert.equal(
    personal.personalValues,
    'Persönlich · Zählschwellen 140° → 70° → 140° · 3 Wdh. von 150° bis 60° · typisches Tempo 2,3 s',
  )
  assert.match(personal.personalNote, /^Nach 5 Sekunden beginnt die Messung/)
  const measured = { ...saved, dominant: { name: 'Knie', range: 41.6 } }
  const review = personalTexts({ ...base, choice: '0', result: measured, saved: measured })
  assert.equal(review.personalHeading, 'Messung prüfen')
  assert.match(review.personalValues, /^Vorschlag · /)
  assert.equal(
    review.personalNote,
    'Größte sichtbare Winkeländerung im Bild bei Knie (ca. 42°). Bei einem anderen Kamerawinkel erneut messen.',
  )
  assert.equal(review.learn, 'Wiederholen')
  const hold = personalTexts({ ...base, id: 'front', e: exercises.front, saved: { start: 160, end: 190 } })
  assert.equal(hold.personalValues, 'Persönlich · Haltebereich 160° – 190° · 3 s gehalten')
})

test('CSV export has one row per repetition and guards formula cells', () => {
  const sets = [
    {
      id: 'curl',
      slot: { name: 'Curl', load: '8 kg' },
      side: 1,
      weight: 8.5,
      unit: 'kg',
      duration: 31.2,
      count: 2,
      detected: 2,
      reps: [
        { first: 1.2, second: 1.6, min: 40.4, max: 150.6, path: 31.04, forearm: NaN },
        { first: 1.3, second: 1.5, min: 41, max: 149, path: null, forearm: 12.4 },
      ],
    },
    {
      id: 'front',
      slot: undefined,
      side: null,
      weight: null,
      unit: 'kg',
      duration: 40,
      count: 37.5,
      detected: 38,
      reps: [],
    },
  ]
  const rows = csvRows(sets)
  assert.equal(rows.length, 4)
  assert.equal(rows[0].length, 20)
  assert.deepEqual(rows[1].slice(0, 10), [1, 'Curl', 'rechts', '8 kg', '8,5', 'kg', '31,2', '2', 'Wdh.', '2'])
  const { first, second, pathName } = exercises.curl
  assert.deepEqual(rows[1].slice(10), [1, first, '1,2', second, '1,6', 40, 151, pathName, '31,0', ''])
  assert.deepEqual(rows[2].slice(17), [pathName, '', 12])
  assert.deepEqual(rows[3].slice(0, 10), [2, exercises.front.name, '', '', '', 'kg', '40,0', '37,5', 's', '38'])
  assert.deepEqual(rows[3].slice(10), Array(10).fill(''))
  const text = csvText([['a"b', '=SUM(A1)', ' -1', 3]])
  assert.equal(text, '\uFEFF"a""b";"\'=SUM(A1)";"\' -1";"3"')
  assert.equal(csvText([[1], [2]]).split('\r\n').length, 2)
})

test('english texts', () => {
  setLanguage('en')
  assert.equal(exercises.goblet.name, 'Goblet squat with dumbbell')
  assert.match(limitsText('curl', exercises.curl), /^For .+ the angle at the joint "Elbow" is used\./)
  assert.equal(num(12.5), '12.5')
  assert.equal(csvText([['Exercise', 12.5]]), '\uFEFF"Exercise","12.5"')
  setLanguage('de')
})

test('german csv keeps semicolon and decimal comma', () => {
  setLanguage('de')
  assert.equal(csvText([['Übung', '12,5']]), '\uFEFF"Übung";"12,5"')
})

test('every exercise has every text in every complete language', () => {
  for (const code of ['en', 'de']) {
    setLanguage(code)
    for (const [id, e] of Object.entries(exercises))
      for (const f of ['name', 'guide', 'first', 'second', 'pathName'])
        assert.ok(e[f] && !e[f].startsWith('exercises.'), code + ' ' + id + ' ' + f)
  }
  setLanguage('de')
})

test('built-in plan names follow the language, openGym names do not', () => {
  setLanguage('en')
  assert.equal(slotName(initialPlan[0]), exercises[initialPlan[0].profile].name)
  assert.equal(initialPlan[0].name, 'Goblet squat with dumbbell')
  setLanguage('de')
  assert.equal(slotName(initialPlan[0]), 'Goblet-Kniebeuge mit Kurzhantel')
  assert.equal(slotName({ ...initialPlan[0], name: 'Alt' }), 'Goblet-Kniebeuge mit Kurzhantel')
  assert.equal(slotName({ name: 'Bench Press', profile: 'bench' }), 'Bench Press')
})

test('english csv rows use english headers and decimal points', () => {
  setLanguage('en')
  const rows = csvRows([{ id: 'curl', side: 1, weight: 7.5, unit: 'kg', duration: 12.25, count: 8, detected: 8, reps: [] }])
  assert.equal(rows[0][0], 'Set')
  assert.equal(rows[1][2], 'right')
  assert.equal(rows[1][4], '7.5')
  assert.equal(rows[1][8], 'reps')
  setLanguage('de')
})

test('sets from drafts saved before 0.6.0 show built-in names in the active language', () => {
  // 0.5.0 stored default-plan slots without the builtin flag and with the German name.
  const old = { name: 'Goblet-Kniebeuge mit Kurzhantel', profile: initialPlan[0].profile, sets: 2, min: 8, max: 12 }
  const r = { id: initialPlan[0].profile, slot: old, planKey: 'default', side: null, weight: 8, unit: 'kg', duration: 20, count: 10, reps: [] }
  setLanguage('en')
  assert.equal(setName(r), 'Goblet squat with dumbbell')
  assert.equal(csvRows([r])[1][1], 'Goblet squat with dumbbell')
  // A set from an openGym plan keeps its stored name.
  assert.equal(setName({ ...r, planKey: '["scope","r1","kg",[]]', slot: { ...old, name: 'Bench Press' } }), 'Bench Press')
  setLanguage('de')
})
