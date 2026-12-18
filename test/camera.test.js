import test from 'node:test'
import assert from 'node:assert/strict'
import { frameGeometry, requestPortrait } from '../shared/camera.js'
import { initialPlan, planFromRoutine, defaultId } from '../shared/plans.js'
import { exercises } from '../shared/exercises.js'
test('The default keeps all edges of every camera format', () => {
  for (const [w, h] of [
    [1920, 1080],
    [720, 1280],
    [640, 480],
  ]) {
    const g = frameGeometry(w, h, 'original')
    assert.deepEqual([g.x, g.y, g.width, g.height], [0, 0, w, h])
  }
})
test('Rotation never zooms, center cropping only happens on request', () => {
  for (const mode of ['left', 'right']) {
    const g = frameGeometry(1280, 720, mode)
    assert.deepEqual([g.width, g.height, g.sw, g.sh], [720, 1280, 1280, 720])
  }
  assert.equal(frameGeometry(1280, 720, 'portrait').width, 405)
})
test('9:16 request cannot crop an unsupported virtual camera', async () => {
  const track = {
    getSettings: () => ({ width: 1920, height: 1080 }),
    async applyConstraints(c) {
      assert.equal(c.resizeMode.exact, 'none')
      throw Object.assign(Error(), { name: 'OverconstrainedError' })
    },
  }
  assert.equal(await requestPortrait(track), false)
})
test('Accept actual portrait dimensions', async () => {
  let settings = { width: 1920, height: 1080 }
  const track = {
    getSettings: () => settings,
    async applyConstraints(c) {
      settings = { width: c.width.exact, height: c.height.exact }
    },
  }
  assert.equal(await requestPortrait(track), true)
  assert.deepEqual(settings, { width: 720, height: 1280 })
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
