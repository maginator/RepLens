import test from 'node:test'
import assert from 'node:assert/strict'
import { SetFlow, exerciseFor, pickSide, busyModes } from '../shared/setflow.js'
import { exercises } from '../shared/exercises.js'

// Landmarks with the curl joints (11, 13, 15 left, +1 right) at the given visibility.
function pose(left, right) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }))
  for (const i of exercises.curl.joints) {
    p[i] = { x: 0.5, y: 0.5, visibility: left }
    p[i + 1] = { x: 0.5, y: 0.5, visibility: right }
  }
  return p
}
function flowFor(mode, side) {
  const flow = new SetFlow()
  flow.prepare(exerciseFor('curl', null, null), { data: null })
  flow.mode = mode
  flow.side = side
  return flow
}

test('exerciseFor applies personal thresholds and the plan name without touching the profile', () => {
  const e = exerciseFor('curl', { name: 'Mein Curl' }, { start: 140, end: 70 })
  assert.deepEqual([e.name, e.start, e.end], ['Mein Curl', 140, 70])
  assert.equal(e.joints, exercises.curl.joints)
  assert.notEqual(exercises.curl.name, 'Mein Curl')
  assert.equal(exercises.curl.start === 140, false)
  assert.deepEqual(exerciseFor('curl', null, null), { ...exercises.curl })
})

test('prepare and begin reset the set state', () => {
  const flow = flowFor('done', 1)
  flow.trace(1, 90)
  flow.seen = 5
  flow.prepare(exerciseFor('squat', null, null), { data: null })
  assert.deepEqual([flow.side, flow.seen, flow.traces, flow.counter.reps], [null, -10, [], []])
  flow.holdClock.sample(0, true)
  flow.holdClock.sample(0.2, true)
  flow.baseline.push([0, 1])
  flow.rest = 3
  flow.mode = 'count'
  flow.begin(12)
  assert.deepEqual(
    [flow.mode, flow.started, flow.holdClock.seconds, flow.baseline, flow.rest, flow.seen],
    ['run', 12, 0, [], null, -10],
  )
})

test('active covers exactly the modes that lock the controls', () => {
  const flow = new SetFlow()
  for (const mode of ['off', 'loading', 'preview', 'done', ...busyModes]) {
    flow.mode = mode
    assert.equal(flow.active, busyModes.includes(mode), mode)
  }
})

test('trace keeps the last 12 seconds', () => {
  const flow = new SetFlow()
  for (let t = 0; t <= 20; t++) flow.trace(t, t * 2)
  assert.deepEqual(flow.traces[0], [8, 16])
  assert.equal(flow.traces.length, 13)
})

test('relative waits 0.8 s for the resting torso angle, then counts from its median', () => {
  const flow = new SetFlow()
  flow.begin(0)
  assert.equal(flow.relative(0, 10), null)
  assert.equal(flow.relative(0.4, 30), null)
  assert.equal(flow.relative(0.8, 20), 0)
  assert.equal(flow.rest, 20)
  assert.equal(flow.relative(1, 35), 15)
  assert.equal(flow.relative(1.2, 5), 0)
  assert.equal(flow.baseline.length, 3)
})

test('pickSide follows a manual choice', () => {
  const flow = flowFor('run', 0)
  assert.equal(pickSide('1', pose(1, 0), flow, 3), 1)
  assert.equal(pickSide('0', pose(0, 1), flow, 3), 0)
})

test('pickSide takes the better side first and switches only when clearly better', () => {
  assert.equal(pickSide('auto', pose(0.6, 0.9), flowFor('preview', null), 0), 1)
  assert.equal(pickSide('auto', null, flowFor('preview', null), 0), 0)
  assert.equal(pickSide('auto', pose(0.8, 0.9), flowFor('preview', 0), 0), 0)
  assert.equal(pickSide('auto', pose(0.7, 0.9), flowFor('preview', 0), 0), 1)
  assert.equal(pickSide('auto', pose(0.9, 0.7), flowFor('done', 1), 0), 0)
})

test('pickSide keeps the side during a lesson once measuring started', () => {
  const flow = flowFor('learn', 0)
  flow.deadline = 5
  flow.lesson = { last: null }
  assert.equal(pickSide('auto', pose(0.5, 0.9), flow, 6), 1)
  flow.side = 0
  flow.lesson = { last: 5.9 }
  assert.equal(pickSide('auto', pose(0.5, 0.9), flow, 4), 1)
  flow.side = 0
  assert.equal(pickSide('auto', pose(0.5, 0.9), flow, 6), 0)
})

test('pickSide during a set switches only before anything was counted and after 1 s unseen', () => {
  const flow = flowFor('run', 0)
  flow.seen = 2
  assert.equal(pickSide('auto', pose(0.9, 0.95), flow, 3.5), 1)
  assert.equal(pickSide('auto', pose(0.95, 0.9), flow, 3.5), 0)
  flow.side = 0
  assert.equal(pickSide('auto', pose(0.1, 0.9), flow, 2.5), 0)
  flow.counter.reps.push({})
  assert.equal(pickSide('auto', pose(0.1, 0.9), flow, 3.5), 0)
  flow.counter.reps.pop()
  flow.counter.stage = 2
  assert.equal(pickSide('auto', pose(0.1, 0.9), flow, 3.5), 0)
  flow.counter.stage = 0
  flow.holdClock.seconds = 1
  assert.equal(pickSide('auto', pose(0.1, 0.9), flow, 3.5), 0)
})
