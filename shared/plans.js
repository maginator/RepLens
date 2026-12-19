import { plan, exercises, goal, weight, isTimed } from './exercises.js'
import { t, formatNumber } from './i18n.js'
export const profiles = new Map(
  Object.entries({
    '0463': 'front',
    '0334': 'raise',
    '0426': 'press',
    '0814': 'dip',
    '0416': 'curl',
    1197: 'squat',
    1760: 'goblet',
    '0289': 'dbbench',
    '0292': 'dbrow',
    1459: 'rdl',
    '0405': 'seated',
    '0274': 'crunch',
    3544: 'hold',
    '0313': 'hammer',
    '0031': 'curl',
    '0294': 'curl',
    3593: 'squat',
    '0662': 'push',
    '0025': 'bench',
    '0027': 'row',
    '0652': 'pull',
    '0032': 'hinge',
  }),
)
export const defaultId = (id) =>
  id === 'raiseHold' ? '0334' : [...profiles].find(([, profile]) => profile === id)?.[0]
// The built-in plan. name, goal and load follow the active language; copies keep the
// text of the moment they were made (as stored drafts do).
export const initialPlan = Object.entries(plan).map(([id, e]) =>
  Object.defineProperties(
    {
      key: id,
      gymId: defaultId(id),
      unit: 'kg',
      weight: e.weight ?? 0,
      profile: id,
      builtin: true,
      sets: 2,
      min: e.min,
      max: e.max,
      side: id === 'dbrow',
    },
    {
      name: { get: () => exercises[id].name, enumerable: true },
      goal: { get: () => goal(id), enumerable: true },
      load: { get: () => weight(id), enumerable: true },
    },
  ),
)
// Display name of a plan entry: built-in exercises in the active language, others as stored.
export const slotName = (item) =>
  item.builtin && Object.hasOwn(exercises, item.profile) ? exercises[item.profile].name : item.name
// Display name of a recorded set's plan entry. Sets of the default plan count as built-in even
// without the flag: drafts saved before 0.6.0 stored them with the German name and no flag.
export const setName = (r) =>
  r.slot ? slotName(r.planKey === 'default' ? { ...r.slot, builtin: true } : r.slot) : undefined
export function scheduled(data, date = new Date()) {
  const day = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
  return data.dayPlan?.[day] ?? data.week?.[date.getDay()]
}
const variants = new Map(
  [
    ['0868', 'curl', 'Kabelzug-Curl'],
    ['0166', 'hammer', 'Hammer-Curl am Kabelzug'],
    ['0318', 'curl', 'Schrägbank-Curl'],
    ['0297', 'curl', 'Konzentrationscurl'],
    ['0085', 'rdl', 'Rumänisches Kreuzheben mit Langhantel'],
    ['6552', 'rdl', 'Rumänisches Kreuzheben am Kabelzug'],
    ['4861', 'rdl', 'Rumänisches Kreuzheben mit Kettlebell'],
    ['0042', 'squat', 'Frontkniebeuge'],
    ['3948', 'squat', 'Air Squat'],
    ['0534', 'goblet', 'Goblet Squat mit Kettlebell'],
    ['0047', 'bench', 'Schrägbankdrücken'],
    ['0314', 'dbbench', 'Schrägbankdrücken mit Kurzhanteln'],
    ['0091', 'seated', 'Schulterdrücken mit Langhantel im Sitzen'],
    ['0861', 'row', 'Kabelrudern im Sitzen'],
    ['1350', 'row', 'Rudern an der Maschine'],
    ['1326', 'pull', 'Klimmzug im Untergriff'],
    ['0283', 'push', 'Diamant-Liegestütz'],
    ['0715', 'hold', 'Seitstütz'],
    ['1470', 'hold', 'Seitlicher Plank'],
    ['2135', 'front', 'Plank mit Zusatzgewicht'],
    ['0178', 'raise', 'Seitheben am Kabelzug'],
    ['0192', 'raise', 'Einarmiges Seitheben am Kabelzug'],
    ['0355', 'raise', 'Einarmiges Seitheben'],
    ['0396', 'raise', 'Seitheben im Sitzen'],
    ['2234', 'raise', 'Seitheben im Stehen'],
    ['0907', 'raise', 'Seitheben mit Band'],
    ['0584', 'raise', 'Seitheben an der Maschine'],
    ['2290', null, 'Bulgarian Split Squat mit Kurzhanteln'],
    ['0781', null, 'Split Squat'],
    ['2960', null, 'Split Squat mit Kurzhanteln'],
  ].map(([id, profile, name]) => [id, { profile, name }]),
)
function byName(name) {
  const n = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  if (/split squat|ausfallschritt|lunge/.test(n)) return { suggestion: 'squat' }
  if (
    /(leg|bein|wrist|handgelenk|hamstring|reverse|rear|dynamic|dynamisch|jack|twist|kombination| to | and | und )/.test(
      n,
    )
  )
    return {}
  const candidates = [
    [/seitstutz|seitlicher plank|side plank/, 'hold'],
    [/^(front |unterarm)?planks?$|^unterarmstutz$/, 'front'],
    [/seit ?heben|lateral raises?/, 'raise'],
    [/liegestutz|push ?ups?/, 'push'],
    [/hammer ?curls?/, 'hammer'],
    [/^(?!.*hammer).*(?:^| |bizeps|biceps|kabelzug)curls?($| )/, 'curl'],
    [/kniebeug|squats?/, 'squat'],
    [/rumani|romanian|(^| )rdl($| )/, 'rdl'],
    [/^(?!.*(?:rumani|romanian)).*(?:kreuzheben|deadlift)/, 'hinge'],
    [/bankdrucken|bench press/, 'bench'],
    [/schulterdrucken|shoulder press|overhead press/, 'press'],
    [/rudern|(^| )rows?($| )/, 'row'],
    [/klimmzug|chin ?ups?|pull ?ups?/, 'pull'],
    [/crunch/, 'crunch'],
    [/(^| )dips?($| )/, 'dip'],
  ].filter(([rule]) => rule.test(n))
  return candidates.length === 1 ? { profile: candidates[0][1] } : {}
}
export function eligibleExercise(e, timed) {
  const max = timed ? e.sec : e.reps
  return (
    !!e.id &&
    !e.complex &&
    !e.pyramid?.length &&
    !e.backoff &&
    e.sets > 0 &&
    max > 0 &&
    (timed || !e.repsMin || e.repsMin <= max) &&
    (!e.mode || ['reps', 'time'].includes(e.mode))
  )
}
export function planFromRoutine(routine, unit, lookup = () => null) {
  return routine.ex.map((e, i) => {
    const timed = e.mode === 'time' || (!e.mode && e.sec > 0)
    const max = timed ? e.sec : e.reps
    const min = timed ? max : e.repsMin || max
    const perSide = (n) => (e.side && !timed ? Math.ceil(n / 2) : n)
    const sets = e.sets
    const known = profiles.get(e.id)
    const variant = variants.get(e.id)
    const name = e.name || variant?.name || exercises[known]?.name || t('plan.unnamed', { id: e.id })
    const guess = known ? { profile: known } : variant || byName(name)
    const proposed = timed && guess.profile === 'raise' ? 'raiseHold' : guess.profile
    const eligible = eligibleExercise(e, timed)
    const compatible = (id) => Object.hasOwn(exercises, id) && isTimed(id) === timed
    const automatic = eligible && compatible(proposed) ? proposed : null
    const selected = lookup(e.id, timed)
    const manual = eligible && compatible(selected)
    const profile = manual ? selected : automatic
    const suggestion =
      eligible && !timed && !automatic
        ? variant && !variant.profile
          ? 'squat'
          : guess.suggestion
        : null
    const range = min === max ? String(max) : min + '–' + max
    const goalParams = {
      sets: sets || '–',
      range,
      perSide: min === max ? perSide(max) : perSide(min) + '–' + perSide(max),
    }
    const goal = e.complex
      ? t('plan.goal.variable')
      : !max
        ? '–'
        : t('plan.goal.' + (timed ? 'time' : 'reps') + (e.side ? 'PerSide' : ''), goalParams)
    const load =
      e.weight > 0
        ? t('plan.load.weight', { weight: formatNumber(e.weight), unit })
        : e.bodyweight
          ? t('plan.load.bodyweight')
          : '–'
    return {
      key: 'slot-' + i,
      gymId: e.id,
      eligible,
      timed,
      automatic,
      manual,
      suggestion,
      unit,
      weight:
        e.weight > 0
          ? e.weight
          : e.bodyweight ||
              ['front', 'hold', 'crunch', 'squat', 'dip', 'push', 'pull'].includes(profile)
            ? 0
            : null,
      routineId: routine.id,
      dbLoad: e.dbLoad,
      profile,
      name,
      sets,
      min: perSide(min),
      max: perSide(max),
      side: e.side,
      goal,
      load,
    }
  })
}
