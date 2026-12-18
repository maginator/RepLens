import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { initialPlan, planFromRoutine, defaultId } from '../public/plans.js'
import { exercises } from '../public/exercises.js'
test('live view has no simulator and includes review', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')
  assert.equal(/id="(demo|illustration)"/.test(html), false)
  for (const id of ['weight', 'review', 'restClock', 'sendWorkout'])
    assert.ok(html.includes('id="' + id + '"'))
})
test('plan rows have numeric weight, unit and export ID', () => {
  for (const profile of Object.keys(exercises)) assert.ok(defaultId(profile))
  assert.equal(initialPlan.find((s) => s.profile === 'hammer').weight, 3.5)
  const [slot] = planFromRoutine(
    { id: 'routine', ex: [{ id: '0292', sets: 3, reps: 20, weight: 14, side: true }] },
    'lb',
  )
  assert.deepEqual(
    [slot.weight, slot.unit, slot.gymId, slot.routineId],
    [14, 'lb', '0292', 'routine'],
  )
})
