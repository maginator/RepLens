// MediaPipe landmark triples. The middle point is the vertex of the measured angle.
const elbow = [11, 13, 15],
  knee = [23, 25, 27],
  hip = [11, 23, 25]
const shoulder = [23, 11, 13]
const plank = [11, 23, 27],
  torso = [11, 23]
// name: display name; joints: landmarks for the angle (left side, +1 for right)
// start/end: angle in degrees at the start and turning point of a repetition
// pathName/pathJoint: landmark whose vertical path is reported
// first/second: labels of the two movement phases; guide: camera hint
// min/max/weight: default targets, only for exercises in the built-in plan
const plan = {
  goblet: {
    name: 'Goblet-Kniebeuge mit Kurzhantel',
    joints: knee,
    start: 152,
    end: 112,
    pathName: 'Hüfte',
    pathJoint: 23,
    first: 'Senken',
    second: 'Aufstehen',
    guide:
      'Von der Seite filmen. Hüfte, Knie und Füße durchgehend im Bild halten.',
    min: 8,
    max: 12,
    weight: 8,
  },
  dbbench: {
    name: 'Bankdrücken mit Kurzhanteln',
    joints: elbow,
    start: 149,
    end: 106,
    pathName: 'Handgelenk',
    pathJoint: 15,
    first: 'Senken',
    second: 'Drücken',
    guide:
      'Schräg von der Seite filmen. Beide Enden der Armbewegung müssen sichtbar sein.',
    min: 8,
    max: 12,
    weight: 5.5,
  },
  dbrow: {
    name: 'Einarmiges vorgebeugtes Rudern mit Kurzhantel',
    joints: elbow,
    start: 145,
    end: 89,
    pathName: 'Handgelenk',
    pathJoint: 15,
    first: 'Ziehen',
    second: 'Senken',
    guide:
      'Seitlich zum arbeitenden Arm filmen. Nach jeder Seite beenden und die Seite wechseln.',
    min: 8,
    max: 12,
    weight: 8,
  },
  rdl: {
    name: 'Rumänisches Kreuzheben mit Kurzhanteln',
    joints: hip,
    start: 152,
    end: 119,
    pathName: 'Handgelenk',
    pathJoint: 15,
    first: 'Senken',
    second: 'Aufrichten',
    guide:
      'Aufrecht beginnen. Seitlich auf Hüfthöhe filmen, sodass Schulter, Hüfte und Knie sichtbar sind.',
    min: 8,
    max: 12,
    weight: 8,
  },
  seated: {
    name: 'Sitzendes Schulterdrücken mit Kurzhanteln',
    joints: elbow,
    start: 101,
    end: 149,
    pathName: 'Handgelenk',
    pathJoint: 15,
    first: 'Drücken',
    second: 'Senken',
    guide:
      'Leicht schräg von vorne filmen. Von der Schulter bis über die gestreckten Arme Platz lassen.',
    min: 8,
    max: 12,
    weight: 4.5,
  },
  crunch: {
    name: 'Crunch am Boden',
    joints: torso,
    start: 6,
    end: 14,
    pathName: 'Schulter',
    pathJoint: 11,
    first: 'Heben',
    second: 'Senken',
    guide:
      'Seitlich auf Bodenhöhe filmen. Zu Beginn eine Sekunde flach liegen. Schulter und Hüfte freihalten.',
    min: 10,
    max: 15,
    weight: null,
  },
  hold: {
    name: 'Schräger Seitstütz mit Körpergewicht',
    joints: plank,
    start: 155,
    end: 155,
    pathName: 'Hüfte',
    pathJoint: 23,
    first: 'Halten',
    second: 'Pause',
    guide:
      'Von vorn filmen, Schulter bis Fuß im Bild. Die Uhr zählt bei sichtbarer, annähernd gerader Körperlinie.',
    min: 25,
    max: 25,
    weight: null,
  },
  hammer: {
    name: 'Hammer-Curl mit Kurzhantel',
    joints: elbow,
    start: 148,
    end: 72,
    pathName: 'Handgelenk',
    pathJoint: 15,
    first: 'Heben',
    second: 'Senken',
    guide:
      'Seitlich zum arbeitenden Arm filmen. Griffart wird nicht erkannt. Bei parallelen Curls einen Arm auswerten.',
    min: 8,
    max: 12,
    weight: 3.5,
  },
}
const goal = (id) =>
  id === 'hold'
    ? '2 × 25 s'
    : id === 'dbrow'
      ? '2 × 16–24 · 8–12 je Seite'
      : '2 × ' + plan[id].min + '–' + plan[id].max
const weight = (id) =>
  plan[id].weight === null ? 'Körpergewicht' : String(plan[id].weight).replace('.', ',') + ' kg'
const exercises = {
  ...plan,
  front: {
    name: 'Plank',
    joints: plank,
    start: 155,
    end: 180,
    pathName: 'Hüfte',
    pathJoint: 23,
    first: 'Halten',
    second: 'Pause',
    guide:
      'Seitlich auf Bodenhöhe filmen. Schulter, Hüfte und Knöchel müssen sichtbar sein.',
  },
  raise: {
    name: 'Seitheben',
    joints: shoulder,
    start: 24,
    end: 76,
    pathName: 'Ellbogen',
    pathJoint: 13,
    first: 'Heben',
    second: 'Senken',
    guide:
      'Frontal filmen. Mit abgesenktem Arm beginnen. Hüfte, Schulter und Ellbogen im Bild halten.',
  },
  raiseHold: {
    name: 'Seitheben · halten',
    joints: shoulder,
    start: 78,
    end: 102,
    pathName: 'Ellbogen',
    pathJoint: 13,
    first: 'Halten',
    second: 'Pause',
    guide:
      'Frontal filmen. Die Uhr läuft, solange der sichtbare Oberarm im Zielbereich zum Rumpf bleibt.',
  },
  curl: {
    name: 'Bizepscurls',
    joints: elbow,
    start: 148,
    end: 72,
    pathName: 'Handgelenk',
    pathJoint: 15,
    first: 'Heben',
    second: 'Senken',
    guide:
      'Seitlich zum arbeitenden Arm. Schulter, Ellbogen und Hand im Bild halten.',
  },
  squat: {
    name: 'Kniebeugen',
    joints: knee,
    start: 154,
    end: 107,
    pathName: 'Hüfte',
    pathJoint: 23,
    first: 'Senken',
    second: 'Aufstehen',
    guide:
      'Von der Seite filmen. Hüfte, Knie und Füße müssen durchgehend sichtbar sein.',
  },
  push: {
    name: 'Liegestütze',
    joints: elbow,
    start: 150,
    end: 106,
    pathName: 'Schulter',
    pathJoint: 11,
    first: 'Senken',
    second: 'Drücken',
    guide:
      'Kamera seitlich auf Bodennähe. Den ganzen Körper im Querformat erfassen.',
  },
  press: {
    name: 'Schulterdrücken',
    joints: elbow,
    start: 94,
    end: 152,
    pathName: 'Handgelenk',
    pathJoint: 15,
    first: 'Drücken',
    second: 'Senken',
    guide:
      'Leicht schräg von vorn filmen. Platz für die Hände über dem Kopf lassen.',
  },
  bench: {
    name: 'Bankdrücken',
    joints: elbow,
    start: 150,
    end: 103,
    pathName: 'Handgelenk',
    pathJoint: 15,
    first: 'Senken',
    second: 'Drücken',
    guide:
      'Schräg von der Seite filmen. Schulter, Ellbogen und Handgelenk frei sichtbar halten.',
  },
  row: {
    name: 'Rudern',
    joints: elbow,
    start: 145,
    end: 86,
    pathName: 'Handgelenk',
    pathJoint: 15,
    first: 'Ziehen',
    second: 'Senken',
    guide:
      'Für vorgebeugtes Rudern seitlich filmen. Den näheren Arm freihalten.',
  },
  pull: {
    name: 'Klimmzüge',
    joints: elbow,
    start: 148,
    end: 84,
    pathName: 'Schulter',
    pathJoint: 11,
    first: 'Ziehen',
    second: 'Senken',
    guide:
      'Schräg von vorne filmen. Die Stange und beide Ellbogen im Bild halten.',
  },
  dip: {
    name: 'Dips',
    joints: elbow,
    start: 148,
    end: 104,
    pathName: 'Schulter',
    pathJoint: 11,
    first: 'Senken',
    second: 'Drücken',
    guide:
      'Von der Seite filmen. Der Holm darf den Ellbogen nicht verdecken.',
  },
  hinge: {
    name: 'Kreuzheben',
    joints: hip,
    start: 112,
    end: 157,
    pathName: 'Handgelenk',
    pathJoint: 15,
    first: 'Heben',
    second: 'Senken',
    guide:
      'Seitlich auf Hüfthöhe filmen. Die Zählung beginnt in der unteren Position.',
  },
}
const angleName = (e) =>
  e.joints === shoulder
    ? 'Schulter'
    : e.joints === torso
      ? 'Rumpfneigung'
      : e.joints === plank
        ? 'Körperlinie'
        : e.joints === elbow
          ? 'Ellbogen'
          : e.joints === hip
            ? 'Hüfte'
            : 'Knie'

export { plan, exercises, angleName, plank, torso, goal, weight }

export const isTimed = (id) => ['front', 'hold', 'raiseHold'].includes(id)
