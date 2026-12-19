import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PlanState,
  defaultTitle,
  slotResult,
  progressText,
  routineSummary,
} from '../shared/planstate.js'
import { initialPlan } from '../shared/plans.js'
import { setLanguage } from '../shared/i18n.js'

setLanguage('de')

const routine = {
  id: 'r1',
  name: 'Oberkörper',
  ex: [
    { id: '0292', sets: 2, reps: 10, side: true },
    { id: 'unknown', name: 'Etwas anderes', sets: 1, reps: 5 },
  ],
}
const imported = { scope: 'srv', unit: 'lb', routines: [routine] }

test('a new plan state is the default plan', () => {
  const plan = new PlanState()
  assert.deepEqual([plan.slots, plan.key, plan.title, plan.active], [initialPlan, 'default', defaultTitle(), null])
  assert.equal(plan.unit(undefined), 'kg')
  assert.equal(plan.scope(initialPlan[0]), 'local')
})

test('apply sets slots, key, title and active routine together, and back', () => {
  const plan = new PlanState()
  plan.imported = imported
  plan.apply(routine)
  assert.deepEqual(plan.active, { data: imported, routine })
  assert.equal(plan.key, JSON.stringify(['srv', 'r1', 'lb', routine.ex]))
  assert.equal(plan.title, 'Oberkörper')
  assert.equal(plan.slots.length, 2)
  assert.equal(plan.unit(undefined), 'lb')
  assert.equal(plan.unit({ unit: 'kg' }), 'kg')
  assert.equal(plan.scope(plan.slots[0]), 'srv')
  assert.equal(plan.slot(plan.slots[1].key), plan.slots[1])
  plan.apply(undefined)
  assert.deepEqual([plan.slots, plan.key, plan.title, plan.active], [initialPlan, 'default', defaultTitle(), null])
})

test('completed counts sets of this plan and slot with a count, per side if needed', () => {
  const plan = new PlanState()
  const row = initialPlan.find((s) => s.side)
  const other = initialPlan.find((s) => !s.side)
  const sets = [
    { planKey: 'default', slot: row, count: 8, side: 0 },
    { planKey: 'default', slot: row, count: 0, side: 1 },
    { planKey: 'default', slot: row, count: 9, side: 1 },
    { planKey: 'other', slot: row, count: 9, side: 1 },
    { planKey: 'default', slot: other, count: 10, side: null },
    { planKey: 'default', slot: other, count: 10, side: 1 },
  ]
  assert.equal(plan.completed(sets, row, 0).length, 1)
  assert.equal(plan.completed(sets, row, 1).length, 1)
  assert.equal(plan.completed(sets, other, 0).length, 2)
  assert.equal(plan.info(sets, row), 'L 1/2 · R 1/2')
  assert.equal(plan.info(sets, other), '2/2')
  assert.equal(plan.nextSide(sets, row), 0)
  assert.equal(plan.nextSide(sets.slice(0, 1), row), 1)
  assert.equal(plan.nextSide([], row), 0)
})

test('slot result and progress texts', () => {
  const item = { profile: 'curl', min: 8, max: 12 }
  assert.equal(slotResult({ profile: null }, [], false), 'Ohne Analyse')
  assert.equal(slotResult(item, [{ count: 12 }], false), 'Offen')
  assert.equal(slotResult(item, [{ count: 12 }, { count: 13 }], true), 'Oberes Ziel erreicht')
  assert.equal(slotResult(item, [{ count: 12 }, { count: 9 }], true), 'Ziel erreicht')
  assert.equal(slotResult(item, [{ count: 12 }, { count: 7 }], true), 'Unter Ziel')
  assert.equal(slotResult({ ...item, max: 8 }, [{ count: 9 }], true), 'Ziel erreicht')
  assert.equal(progressText(2, 8, 8), '2 / 8 Übungen')
  assert.equal(progressText(0, 3, 5), '0 / 3 Übungen · 2 ohne Analyse')
  assert.equal(routineSummary(initialPlan), '8 Übungen · 8 mit Analyse')
  assert.equal(
    routineSummary([{ profile: 'curl' }, { profile: null }]),
    '2 Übungen · 1 mit Analyse · 1 ohne Analyse',
  )
})

test('applied routine follows locale changes without changing the source or progress', () => {
  const plan = new PlanState()
  const day = {
    id: 'day', name: 'Saturday',
    ex: [
      { id: '0292', name: 'My row', sets: 2, repsMin: 16, reps: 24, side: true, weight: 5.5 },
      { id: '0662', sets: 3, reps: 10, bodyweight: true },
      { id: '0868', sets: 2, reps: 8 },
    ],
  }
  plan.imported = { scope: 'server', unit: 'kg', routines: [day] }
  plan.apply(day)
  const [row, push, cable] = plan.slots
  const sets = [{ slot: row, planKey: plan.key, side: 0, count: 10 }]
  try {
    assert.equal(row.load, '5,5 kg')
    setLanguage('en')
    assert.equal(row.goal, '2 × 16–24 · 8–12 per side')
    assert.equal(row.load, '5.5 kg')
    assert.equal(push.load, 'Body weight')
    assert.equal(row.name, 'My row')
    assert.equal(cable.name, 'Cable curl')
    assert.equal(plan.info(sets, row), 'L 1/2 · R 0/2')
  } finally {
    setLanguage('de')
  }
  assert.equal(push.load, 'Körpergewicht')
  assert.equal(cable.name, 'Kabelzug-Curl')
  assert.match(row.goal, /je Seite/)
})
