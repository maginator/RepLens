import test from 'node:test'
import assert from 'node:assert/strict'
import { plan, exercises, isTimed } from '../shared/exercises.js'
import { Counter, angle } from '../shared/motion.js'
test('8 plan exercises, 20 profiles', () => {
  assert.equal(Object.keys(plan).length, 8)
  assert.equal(Object.keys(exercises).length, 20)
  assert.equal(angle({ x: 0, y: 0 }, { x: 0, y: 2 }, { x: 2, y: 2 }), 90)
})
for (const [id, e] of Object.entries(exercises)) {
  if (isTimed(id)) continue
  test(id + ' counts a complete cycle and drops interrupted motion', () => {
    const c = new Counter(e)
    let t = 0
    let last
    function hold(a) {
      if (last !== undefined)
        for (let i = 1; i <= 16; i++) c.sample((t += 0.04), last + ((a - last) * i) / 16, null)
      for (let i = 0; i < 16; i++) c.sample((t += 0.04), a, null)
      last = a
    }
    const d = Math.sign(e.end - e.start),
      base = e.start - d * 4,
      peak = e.end + d * 8
    hold(base)
    hold((base + peak) / 2)
    hold(base)
    assert.equal(c.reps.length, 0)
    hold(peak)
    t += 1
    hold(base)
    assert.equal(c.reps.length, 0)
    hold(peak)
    hold(base)
    assert.equal(c.reps.length, 1)
  })
}
