import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildWorkout } from '../server/workout.js'
import { saveWorkout } from '../server/opengym.js'
const start = Date.now() - 400000
const row = { id: '0292', group: 'a', count: 10, weight: 8, side: 'L', start, end: start + 20000 }
const session = {
  id: 'replens-' + crypto.randomUUID(),
  unit: 'kg',
  name: 'Test',
  rows: [
    row,
    { ...row, side: 'R', weight: 6, count: 9 },
    { ...row, id: '3544', group: 'b', side: null, count: 24.6, weight: 0 },
  ],
}
const input = { base: 'https://test.example', token: 'ogt_' + 'q'.repeat(43), session }
test('pairs asymmetric sets, counts actual load and rounds holds', () => {
  const w = buildWorkout(session)
  assert.equal(w.vol, 134)
  assert.equal(w.entries[0].sets[0].sides.R.r, 9)
  assert.equal(w.entries[0].sets[0].r, 19)
  assert.equal(w.entries[1].sets[0].sec, 25)
  assert.equal(w.entries[1].sets[0].w, 0)
})
test('per-bell weights, explicit zero, missing weights and invalid counts', () => {
  const build = (over) =>
    buildWorkout({
      ...session,
      rows: [{ ...row, id: '0313', side: null, dbLoad: 'each', ...over }],
    })
  assert.equal(build({}).vol, 160)
  assert.equal(build({ weight: 0 }).vol, 0)
  for (const over of [
    { weight: null },
    { count: 0 },
    { count: 1.5 },
    { weight: -1 },
    { id: 'missing' },
  ])
    assert.throws(() => build(over))
})
test('no change without workout permission', async () => {
  let calls = 0
  await assert.rejects(
    saveWorkout(input, async () => {
      calls++
      return Response.json({ token: { scopes: { workouts: 'view' } } })
    }),
    { status: 403 },
  )
  assert.equal(calls, 1)
})
test('conflict re-reads history and a lost response never doubles a saved workout', async () => {
  const history = [{ id: 'one' }]
  let writes = 0
  const mock = async (url, init) => {
    assert.equal(init.redirect, 'error')
    if (url.pathname.endsWith('/me'))
      return Response.json({ token: { scopes: { workouts: 'apply' } } })
    if (init.method === 'GET')
      return Response.json({
        rev: history.length,
        wid: 'revision',
        state: { workouts: history, unit: 'kg', routines: [{ id: 'other' }] },
      })
    writes++
    const body = JSON.parse(init.body)
    assert.deepEqual(Object.keys(body.state), ['workouts'])
    assert.equal(body.baseRev, history.length)
    assert.equal(body.baseWid, 'revision')
    if (writes === 1) {
      history.push({ id: 'other' })
      return Response.json({}, { status: 409 })
    }
    assert.deepEqual(body.state.workouts.slice(0, 2), history)
    history.push(body.state.workouts.at(-1))
    throw Error('lost response')
  }
  await assert.rejects(saveWorkout(input, mock))
  assert.equal((await saveWorkout(input, mock)).duplicate, true)
  assert.equal(writes, 2)
  assert.equal(history.length, 3)
})
test('workout date follows the browser time zone', () => {
  const t = Date.UTC(2026, 11, 17, 23, 30)
  const build = (tz) =>
    buildWorkout({
      ...session,
      tz,
      rows: [
        { ...row, id: '3544', group: 'b', side: null, count: 24.6, weight: 0, start: t, end: t + 20000 },
      ],
    })
  const berlin = build('Europe/Berlin')
  assert.equal(berlin.d, '2026-12-18')
  assert.equal(berlin.tz, 'Europe/Berlin')
  const newYork = build('America/New_York')
  assert.equal(newYork.d, '2026-12-17')
  assert.equal(newYork.tz, 'America/New_York')
  assert.equal(build('Mars/Base').tz, Intl.DateTimeFormat().resolvedOptions().timeZone)
})
test('every zone the browser can report is accepted, anything else falls back', () => {
  const t = Date.UTC(2026, 11, 17, 20, 0)
  const build = (tz) =>
    buildWorkout({
      ...session,
      tz,
      rows: [
        { ...row, id: '3544', group: 'b', side: null, count: 24.6, weight: 0, start: t, end: t + 20000 },
      ],
    })
  assert.equal(build('UTC').tz, 'UTC')
  assert.equal(build('UTC').d, '2026-12-17')
  const kolkata = build('Asia/Kolkata')
  assert.equal(kolkata.tz, 'Asia/Kolkata')
  assert.equal(kolkata.d, '2026-12-18')
  assert.equal(build('Europe/Kyiv').tz, 'Europe/Kyiv')
  const fallback = Intl.DateTimeFormat().resolvedOptions().timeZone
  for (const tz of [undefined, null, 42, {}, '', 'Mars/Base', 'Europe/' + 'x'.repeat(80)]) {
    assert.equal(build(tz).tz, fallback, String(tz))
  }
})
