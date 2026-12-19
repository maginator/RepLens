import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getPlans, saveWorkout, checkOpenGymBase } from '../server/opengym.js'
import { planFromRoutine, scheduled } from '../shared/plans.js'
import { setLanguage } from '../shared/i18n.js'

setLanguage('de')
const token = 'ogt_' + 'x'.repeat(43)
const state = {
  unit: 'kg',
  week: { 1: 'other' },
  dayPlan: { '2026-04-06': 'a' },
  workouts: [{ name: 'Private' }],
  routines: [
    {
      id: 'a',
      name: 'Montag',
      ex: [
        { id: '0292', sets: 3, repsMin: 16, reps: 24, side: true, weight: 5.5 },
        { id: '3544', sets: 2, sec: 25, mode: 'time', bodyweight: true },
        { id: 'custom', sets: 1, reps: 10 },
      ],
    },
  ],
  customEx: [{ id: 'custom', n: 'Andere Übung' }],
}
test('only reads plans, never follows redirects or returns unrelated state', async () => {
  const data = await getPlans(
    { base: 'https://training.example/gym/', token },
    async (url, init) => {
      assert.equal(String(url), 'https://training.example/gym/api/token/data')
      assert.equal(init.method, 'GET')
      assert.equal(init.headers.Authorization, 'Bearer ' + token)
      assert.equal(init.redirect, 'error')
      return Response.json({ state })
    },
  )
  assert.ok(!JSON.stringify(data).includes('Private'))
  assert.ok(!JSON.stringify(data).includes(token))
  assert.equal(scheduled(data, new Date(2026, 3, 6)), 'a')
  const slots = planFromRoutine(data.routines[0], data.unit)
  assert.equal(slots[0].profile, 'dbrow')
  assert.equal(slots[0].sets, 3)
  assert.equal(slots[0].min, 8)
  assert.equal(slots[0].max, 12)
  assert.equal(slots[0].load, '5,5 kg')
  assert.equal(slots[1].goal, '2 × 25 s')
  assert.equal(slots[2].name, 'Andere Übung')
  assert.ok(!slots[2].profile)
})
test('untrusted transport, credentials in address, invalid token and absent plan permission', async () => {
  let called = false
  for (const base of [
    'http://example.org',
    'https://user:pass@example.org',
    'file:///tmp',
    'https://example.org?x=y',
  ])
    await assert.rejects(
      getPlans({ base, token }, () => {
        called = true
      }),
    )
  await assert.rejects(
    getPlans({ base: 'https://example.org', token: 'bad' }, () => {
      called = true
    }),
  )
  assert.equal(called, false)
  await assert.rejects(
    getPlans({ base: 'https://example.org', token }, async () =>
      Response.json({ state: { workouts: [] } }),
    ),
    { status: 403 },
  )
})
test('http only with the switch and only to the home network', async () => {
  const resolve = async (host) => ({ address: host === 'opengym' ? '172.18.0.4' : '93.184.216.34', family: 4 })
  await assert.rejects(checkOpenGymBase('http://192.168.1.5:8080', { allowHttp: false, resolve }), { status: 400 })
  await assert.rejects(checkOpenGymBase('http://opengym:8080', { allowHttp: false, resolve }), { status: 400 })
  for (const base of ['http://192.168.1.5:8080', 'http://10.0.0.2', 'http://172.31.0.1', 'http://opengym:8080'])
    assert.equal((await checkOpenGymBase(base, { allowHttp: true, resolve })).href, new URL(base).href)
  for (const base of [
    'http://8.8.8.8',
    'http://172.32.0.1',
    'http://gym.example.com',
    'http://[fd00::1]',
    'http://other',
  ])
    await assert.rejects(checkOpenGymBase(base, { allowHttp: true, resolve }), { status: 400 }, base)
  await assert.rejects(
    checkOpenGymBase('http://nowhere', { allowHttp: true, resolve: async () => Promise.reject(new Error('x')) }),
    { status: 400 },
  )
  assert.ok(await checkOpenGymBase('https://gym.example.com', { allowHttp: false, resolve }))
  assert.ok(await checkOpenGymBase('http://localhost:3000', { allowHttp: false, resolve }))
  assert.ok(await checkOpenGymBase('http://[::1]:3000', { allowHttp: false, resolve }))
})
test('http://opengym resolving to a public address is rejected with the switch on', async () => {
  await assert.rejects(
    checkOpenGymBase('http://opengym', { allowHttp: true, resolve: async () => ({ address: '93.184.216.34', family: 4 }) }),
    { status: 400 },
  )
})
test('the home-network check runs before every request of a multi-request flow', async () => {
  const start = Date.now() - 400000
  const session = {
    id: 'replens-' + crypto.randomUUID(),
    unit: 'kg',
    name: 'Test',
    rows: [{ id: '3544', group: 'b', count: 20, weight: 0, start, end: start + 20000 }],
  }
  let lookups = 0
  const resolve = async () => ({ address: ++lookups === 1 ? '172.18.0.4' : '93.184.216.34', family: 4 })
  const urls = []
  const request = async (url, init) => {
    urls.push(String(url))
    if (url.pathname.endsWith('/me')) return Response.json({ token: { scopes: { workouts: 'apply' } } })
    return Response.json({ rev: 1, wid: 'w', state: { workouts: [], unit: 'kg' } })
  }
  await assert.rejects(
    saveWorkout({ base: 'http://opengym:8080', token, session }, request, { allowHttp: true, resolve }),
    { status: 400 },
  )
  assert.equal(lookups, 2)
  assert.deepEqual(urls, ['http://opengym:8080/api/token/me'])
})
test('all eight built-in exercises map from catalogue IDs', () => {
  assert.deepEqual(
    planFromRoutine(
      {
        ex: ['1760', '0289', '0292', '1459', '0405', '0274', '3544', '0313'].map((id) => ({
          id,
          sets: 2,
          ...(id === '3544' ? { mode: 'time', sec: 25 } : { reps: 12 }),
        })),
      },
      'kg',
    ).map((e) => e.profile),
    ['goblet', 'dbbench', 'dbrow', 'rdl', 'seated', 'crunch', 'hold', 'hammer'],
  )
})
