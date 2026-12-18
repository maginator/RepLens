import { exercises, isTimed } from '../shared/exercises.js'
import { profiles, eligibleExercise } from '../shared/plans.js'
import { isDeepStrictEqual } from 'node:util'
export function fail(status) {
  throw Object.assign(Error(), { status })
}
const check = (ok) => {
  if (!ok) fail(422)
}
const empty = (timed) => ({ w: 0, [timed ? 'sec' : 'r']: 0, done: false })
// Intl.supportedValuesOf lacks UTC and aliases such as Asia/Kolkata, which browsers report.
function isTimeZone(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

export function buildWorkout(session, routines = []) {
  const { id, rows, name, unit } = session || {}
  check(/^replens-[a-f0-9-]{36}$/.test(id) && ['kg', 'lb'].includes(unit))
  check(typeof name === 'string' && name.trim() && name.length <= 160)
  check(Array.isArray(rows) && rows.length > 0 && rows.length <= 250)
  const groups = new Map(),
    routineIds = new Set()
  let start = Infinity,
    end = 0,
    vol = 0
  for (const row of rows) {
    check(
      row &&
        typeof row.id === 'string' &&
        row.id &&
        row.id.length <= 160 &&
        typeof row.group === 'string' &&
        row.group.length <= 200,
    )
    const id = row.profile ?? profiles.get(row.id)
    check(Object.hasOwn(exercises, id))
    const timed = isTimed(id)
    const canonical = profiles.get(row.id)
    if (
      !canonical ||
      (isTimed(canonical) !== timed && !(id === 'raiseHold' && row.id === '0334' && !row.routineId))
    ) {
      const routine = Array.isArray(routines) && routines.find((r) => r?.id === row.routineId)
      check(
        row.routineId &&
          Array.isArray(routine?.ex) &&
          routine.ex.some(
            (e) =>
              e?.id === row.id &&
              (e.mode === 'time' || (!e.mode && e.sec > 0)) === timed &&
              eligibleExercise(e, timed),
          ),
      )
    }
    check(
      Number.isFinite(row.count) &&
        row.count >= 1 &&
        (timed ? row.count <= 21600 : Number.isInteger(row.count) && row.count <= 1000),
    )
    check(
      Number.isFinite(row.weight) && row.weight >= 0 && row.weight <= (unit === 'kg' ? 2000 : 4409),
    )
    check(
      Number.isSafeInteger(row.start) &&
        row.start > 0 &&
        Number.isSafeInteger(row.end) &&
        row.end >= row.start &&
        row.end <= Date.now() + 60000,
    )
    check(row.side == null || ['L', 'R'].includes(row.side))
    start = Math.min(start, row.start)
    end = Math.max(end, row.end)
    const target = { id: row.id, mode: timed ? 'time' : 'reps' }
    if (row.side) target.side = true
    if (['each', 'total'].includes(row.dbLoad)) target.dbLoad = row.dbLoad
    if (row.routineId) {
      check(typeof row.routineId === 'string' && row.routineId.length <= 160)
      routineIds.add(row.routineId)
    }
    if (!groups.has(row.group))
      groups.set(row.group, {
        id: row.id,
        target,
        sets: [],
        topW: null,
        ...(row.routineId ? { rid: row.routineId } : {}),
      })
    const entry = groups.get(row.group)
    check(isDeepStrictEqual(entry.target, target) && entry.rid === (row.routineId || undefined))
    const set = {
      w: row.weight,
      ...(timed ? { sec: Math.round(row.count) } : { r: row.count }),
      done: true,
    }
    if (!row.side) entry.sets.push(set)
    else {
      // The nth left side and nth right side share one openGym row.
      let pair = entry.sets.find((item) => !item.sides[row.side].done)
      if (!pair) {
        pair = { sides: { L: empty(timed), R: empty(timed) } }
        entry.sets.push(pair)
      }
      pair.sides[row.side] = set
      const { L, R } = pair.sides
      pair.w = Math.max(L.w, R.w)
      pair.done = L.done && R.done
      if (timed) pair.sec = L.sec + R.sec
      else pair.r = L.r + R.r
    }
    check(entry.sets.length <= 50)
    entry.topW = Math.max(entry.topW || 0, row.weight) || null
    const both = target.dbLoad === 'each' && !row.side && !['1760', '0292'].includes(row.id)
    if (!timed) vol += row.weight * row.count * (both ? 2 : 1)
  }
  check(groups.size <= 40 && end - start <= 86400000)
  const zone = isTimeZone(session?.tz) ? session.tz : null
  const date = new Date(start)
  const d = zone
    ? new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(start)
    : [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0'),
      ].join('-')
  return {
    id,
    d,
    start,
    end,
    name: name.trim(),
    tz: zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    routineIds: [...routineIds],
    routineId: [...routineIds][0] || null,
    bw: null,
    entries: [...groups.values()],
    vol: Math.round(vol * 1000) / 1000,
    prs: [],
    _ts: Date.now(),
  }
}

export async function saveWorkout(session, api) {
  const me = await api('me')
  if (me?.token?.scopes?.workouts !== 'apply') fail(403)
  for (let attempt = 0; attempt < 2; attempt++) {
    const { state, rev, wid } = await api('data')
    if (
      !state ||
      !Number.isSafeInteger(rev) ||
      (state.workouts != null && !Array.isArray(state.workouts))
    )
      fail(409)
    const workout = buildWorkout(session, state.routines)
    const history = state.workouts ?? []
    if ((state.unit || 'kg') !== session.unit) fail(412)
    const existing = history.find((w) => w?.id === workout.id)
    if (existing) {
      if (!isDeepStrictEqual(existing.entries, workout.entries)) fail(409)
      return { ok: true, duplicate: true }
    }
    const workouts = history.slice()
    const at = workouts.findIndex((w) => w?.start > workout.start)
    workouts.splice(at < 0 ? workouts.length : at, 0, workout)
    try {
      const result = await api('data', { baseRev: rev, baseWid: wid, state: { workouts } })
      if (result?.ok !== true || result.unchanged) fail(502)
      return { ok: true }
    } catch (error) {
      if (error.status !== 409 || attempt === 1) throw error
    }
  }
}
