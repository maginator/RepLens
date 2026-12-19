import { t, formatNumber } from './i18n.js'
// MediaPipe landmark triples. The middle point is the vertex of the measured angle.
const elbow = [11, 13, 15],
  knee = [23, 25, 27],
  hip = [11, 23, 25]
const shoulder = [23, 11, 13]
const plank = [11, 23, 27],
  torso = [11, 23]
// name, guide, first, second, pathName: display texts from the catalogs (see TEXT_FIELDS); joints: landmarks for the angle (left side, +1 for right)
// start/end: angle in degrees at the start and turning point of a repetition
// pathName/pathJoint: landmark whose vertical path is reported
// first/second: labels of the two movement phases; guide: camera hint
// min/max/weight: default targets, only for exercises in the built-in plan
const plan = {
  goblet: {
    joints: knee,
    start: 152,
    end: 112,
    pathJoint: 23,
    min: 8,
    max: 12,
    weight: 8,
  },
  dbbench: {
    joints: elbow,
    start: 149,
    end: 106,
    pathJoint: 15,
    min: 8,
    max: 12,
    weight: 5.5,
  },
  dbrow: {
    joints: elbow,
    start: 145,
    end: 89,
    pathJoint: 15,
    min: 8,
    max: 12,
    weight: 8,
  },
  rdl: {
    joints: hip,
    start: 152,
    end: 119,
    pathJoint: 15,
    min: 8,
    max: 12,
    weight: 8,
  },
  seated: {
    joints: elbow,
    start: 101,
    end: 149,
    pathJoint: 15,
    min: 8,
    max: 12,
    weight: 4.5,
  },
  crunch: {
    joints: torso,
    start: 6,
    end: 14,
    pathJoint: 11,
    min: 10,
    max: 15,
    weight: null,
  },
  hold: {
    joints: plank,
    start: 155,
    end: 155,
    pathJoint: 23,
    min: 25,
    max: 25,
    weight: null,
  },
  hammer: {
    joints: elbow,
    start: 148,
    end: 72,
    pathJoint: 15,
    min: 8,
    max: 12,
    weight: 3.5,
  },
}
const goal = (id) =>
  id === 'hold'
    ? t('plan.goal.time', { sets: 2, range: 25 })
    : id === 'dbrow'
      ? t('plan.goal.repsPerSide', { sets: 2, range: '16–24', perSide: '8–12' })
      : t('plan.goal.reps', { sets: 2, range: plan[id].min + '–' + plan[id].max })
const weight = (id) =>
  plan[id].weight === null
    ? t('plan.load.bodyweight')
    : t('plan.load.weight', { weight: formatNumber(plan[id].weight), unit: 'kg' })
const exercises = {
  ...plan,
  front: {
    joints: plank,
    start: 155,
    end: 180,
    pathJoint: 23,
  },
  raise: {
    joints: shoulder,
    start: 24,
    end: 76,
    pathJoint: 13,
  },
  raiseHold: {
    joints: shoulder,
    start: 78,
    end: 102,
    pathJoint: 13,
  },
  curl: {
    joints: elbow,
    start: 148,
    end: 72,
    pathJoint: 15,
  },
  squat: {
    joints: knee,
    start: 154,
    end: 107,
    pathJoint: 23,
  },
  push: {
    joints: elbow,
    start: 150,
    end: 106,
    pathJoint: 11,
  },
  press: {
    joints: elbow,
    start: 94,
    end: 152,
    pathJoint: 15,
  },
  bench: {
    joints: elbow,
    start: 150,
    end: 103,
    pathJoint: 15,
  },
  row: {
    joints: elbow,
    start: 145,
    end: 86,
    pathJoint: 15,
  },
  pull: {
    joints: elbow,
    start: 148,
    end: 84,
    pathJoint: 11,
  },
  dip: {
    joints: elbow,
    start: 148,
    end: 104,
    pathJoint: 11,
  },
  hinge: {
    joints: hip,
    start: 112,
    end: 157,
    pathJoint: 15,
  },
}
// Display texts live in the catalogs; reading a field gives the active language.
// A spread copy keeps the text of the moment it was made.
export const TEXT_FIELDS = ['name', 'guide', 'first', 'second', 'pathName']
for (const [id, e] of Object.entries(exercises))
  for (const field of TEXT_FIELDS)
    Object.defineProperty(e, field, {
      get: () => t('exercises.' + id + '.' + field),
      enumerable: true,
      configurable: true,
    })
const angleName = (e) =>
  t(
    'joints.' +
      (e.joints === shoulder
        ? 'shoulder'
        : e.joints === torso
          ? 'torso'
          : e.joints === plank
            ? 'plank'
            : e.joints === elbow
              ? 'elbow'
              : e.joints === hip
                ? 'hip'
                : 'knee'),
  )

export { plan, exercises, angleName, plank, torso, goal, weight }

export const isTimed = (id) => ['front', 'hold', 'raiseHold'].includes(id)
