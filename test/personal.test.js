import {
  changeMapping,
  resolveRoutine,
  personalSettings,
  setPreferenceStore,
  accountLanguage,
  saveLanguage,
} from '../shared/preferences.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { planFromRoutine } from '../shared/plans.js'
import { exercises } from '../shared/exercises.js'
import { Counter } from '../shared/motion.js'
import {
  Lesson,
  validHold,
  tilt,
  isPersonal,
  HoldClock,
  largestMotion,
} from '../shared/calibration.js'
import { buildWorkout } from '../server/workout.js'
import { setLanguage } from '../shared/i18n.js'

setLanguage('de')

test('plan matches variants, flags ambiguous names, respects manual decisions and modes', () => {
  const r = {
    id: 'p',
    ex: ['0868', '2290', '0463', '0334', '0334', 'mine', 'x', 'y', 'z', 'q'].map((id, i) => ({
      id,
      name: [
        '',
        '',
        '',
        '',
        '',
        'Kabelzug-Curls',
        'Leg curl',
        'Plank',
        'Mein Arm',
        'Seitheben halten',
      ][i],
      sets: 2,
      ...([2, 4, 9].includes(i) ? { sec: 30 } : { reps: 10 }),
    })),
  }
  const a = planFromRoutine(r, 'kg')
  assert.deepEqual(
    a.map((s) => s.profile),
    ['curl', null, 'front', 'raise', 'raiseHold', 'curl', null, null, null, 'raiseHold'],
  )
  assert.equal(a[1].suggestion, 'squat')
  const b = planFromRoutine(r, 'kg', (id) => (id === 'z' ? 'curl' : 'front'))
  assert.equal(b[8].profile, 'curl')
  assert.equal(b[8].name, 'Mein Arm')
  assert.equal(b[8].gymId, 'z')
  assert.equal(b[0].profile, 'curl')
})
function cycles(id, from, to, peaks = [to, to, to]) {
  const lesson = new Lesson(id)
  let t = 0
  const add = (a) => lesson.sample((t += 0.05), a)
  for (let i = 0; i < 20; i++) add(from)
  for (const peak of peaks) {
    for (let i = 1; i <= 40; i++) add(from + (peak - from) * Math.sin((Math.PI * i) / 40))
    for (let i = 0; i < 8; i++) add(from)
  }
  return lesson
}
test('three personal cycles independent of default thresholds, both directions and relative crunch', () => {
  for (const [id, a, b] of [
    ['curl', 137, 86],
    ['raise', 13, 82],
    ['press', 115, 156],
    ['crunch', -5, 14],
  ]) {
    const c = cycles(id, a, b).result
    assert.ok(isPersonal(id, c))
    assert.ok(c.tempo > 1 && c.tempo < 3)
    const e = { ...exercises[id] }
    e.start = c.start
    e.end = c.end
    const counter = new Counter(e)
    for (let i = 0; i < 75; i++)
      counter.sample(
        i * 0.05,
        (id === 'crunch' ? 0 : a) + (b - a) * Math.max(0, Math.sin(((i - 15) * Math.PI) / 40)),
        null,
      )
    assert.equal(counter.reps.length, 1)
  }
})
test('rejects partial, noisy and inconsistent lessons and broken visibility', () => {
  assert.ok(!cycles('curl', 150, 144).result)
  assert.ok(!cycles('curl', 150, 80, [80, 125, 81]).result)
  const lesson = new Lesson('curl')
  for (let i = 0; i < 100; i++) lesson.sample(i * 0.05, i % 2 ? 70 : 160)
  assert.ok(!lesson.result)
  assert.ok(!isPersonal('curl', { start: 70, end: 150, tempo: 2 }))
})
test('static targets require stable tracking, pause out of band and exclude upright planks', () => {
  const lesson = new Lesson('raiseHold')
  for (let i = 0; i < 40; i++) lesson.sample(i * 0.05, 88)
  lesson.sample(2, NaN)
  for (let i = 0; i < 40; i++) lesson.sample(3 + i * 0.05, 88)
  assert.ok(!lesson.result)
  for (let i = 0; i < 40; i++) lesson.sample(5 + i * 0.05, 88)
  assert.ok(isPersonal('raiseHold', lesson.result))
  assert.ok(validHold('raiseHold', 88, lesson.result))
  assert.ok(!validHold('raiseHold', 60, lesson.result))
  assert.ok(!validHold('front', 177, { start: 155, end: 180 }, 87))
  assert.ok(validHold('front', 175, { start: 155, end: 180 }, 5))
  assert.equal(tilt({ x: 1, y: 0 }, { x: 1, y: 10 }), 0)
  assert.equal(tilt({ x: 0, y: 0 }, { x: 1, y: 1 }), 45)
})
test('custom exercise writes only against matching plan and preserves id and time unit', () => {
  const r = { id: 'a', ex: [{ id: 'myhold', sec: 30, sets: 2 }] }
  const s = {
    id: 'replens-' + 'a'.repeat(36),
    name: 'A',
    unit: 'kg',
    rows: [
      {
        id: 'myhold',
        profile: 'raiseHold',
        routineId: 'a',
        group: 'g',
        start: 1,
        end: 10000,
        count: 9.2,
        weight: 4,
      },
    ],
  }
  assert.throws(() => buildWorkout(s))
  const entry = buildWorkout(s, [r]).entries[0]
  assert.equal(entry.id, 'myhold')
  assert.equal(entry.sets[0].sec, 9)
  s.rows[0].profile = 'curl'
  assert.throws(() => buildWorkout(s, [r]))
})

test('hold pauses immediately on occlusion and excludes stale camera frames', () => {
  const clock = new HoldClock()
  for (const [t, valid] of [
    [0, true],
    [0.2, true],
    [0.3, false],
    [0.4, true],
    [2, true],
    [2.2, true],
  ])
    clock.sample(t, valid)
  assert.ok(Math.abs(clock.seconds - 0.4) < 0.001)
})
test('forearm angle at turn ignores outlier and missing frames', () => {
  const c = new Counter(exercises.push)
  for (let i = 0; i < 80; i++)
    c.sample(
      i * 0.05,
      160 - 80 * Math.max(0, Math.sin(((i - 12) * Math.PI) / 40)),
      null,
      i === 33 ? 89 : 12,
    )
  assert.equal(c.reps[0].forearm, 12)
})
test('dominant visible joint excludes sporadic estimates', () => {
  const samples = Array.from({ length: 50 }, (_, i) => ({
    Knie: 100 + i,
    Hüfte: 91 + i / 4,
    Ellbogen: i < 5 ? i * 40 : null,
  }))
  assert.equal(largestMotion(samples).name, 'Knie')
})
test('preferences isolate exercises, profiles, server and side', () => {
  const memory = new Map()
  setPreferenceStore({
    get: (k) => memory.get(k) ?? null,
    set: (k, v) => (v == null ? memory.delete(k) : memory.set(k, v), true),
  })
  const item = { gymId: 'myExercise', timed: false }
  const r = { id: 'a', ex: [{ id: item.gymId, reps: 10, sets: 2 }] }
  const data = { scope: 'one', unit: 'kg' }
  changeMapping(data.scope, item, 'curl')
  assert.equal(resolveRoutine(data, r)[0].profile, 'curl')
  assert.equal(resolveRoutine({ ...data, scope: 'two' }, r)[0].profile, null)
  const saved = cycles('curl', 137, 86).result
  const prefs = (id, side) => personalSettings(data.scope, item, id, side)
  prefs('curl', '0').save(saved)
  assert.deepEqual(prefs('curl', '0').data, saved)
  assert.equal(prefs('curl', '1').data, null)
  assert.equal(prefs('push', '0').data, null)
  changeMapping(data.scope, item, null)
  assert.equal(resolveRoutine(data, r)[0].profile, null)
})
test('preferences use the injected store', () => {
  const memory = new Map()
  setPreferenceStore({
    get: (k) => memory.get(k) ?? null,
    set: (k, v) => (v == null ? memory.delete(k) : memory.set(k, v), true),
  })
  const item = { gymId: 'x1', timed: false }
  assert.equal(changeMapping('s', item, 'curl'), true)
  assert.equal(memory.get('replens.1.' + JSON.stringify(['mapping', 's', 'x1', false])), 'curl')
  changeMapping('s', item, null)
  assert.equal(memory.size, 0)
})

test('a fresh preferences response replaces the previous session cache', () => {
  const r = { id: 'a', ex: [{ id: 'mine', reps: 8, sets: 2 }] }
  const data = { scope: 'one', unit: 'kg' }
  setPreferenceStore({ get: () => null, set: () => true })
  changeMapping('one', { gymId: 'mine', timed: false }, 'curl')
  setPreferenceStore({ get: () => 'push' })
  assert.equal(resolveRoutine(data, r)[0].profile, 'push')
})

test('the language preference keeps only bundled language codes', () => {
  const values = new Map()
  setPreferenceStore({ get: (k) => values.get(k) ?? null, set: (k, v) => (values.set(k, v), true) })
  assert.equal(accountLanguage(), null)
  assert.equal(saveLanguage('en'), true)
  assert.equal(accountLanguage(), 'en')
  assert.equal(saveLanguage('klingon'), false)
  assert.equal(accountLanguage(), 'en')
})
