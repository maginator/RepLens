// Stand-in for the pose model in the e2e build: a person on the left side of the body doing
// one even repetition of the selected exercise every 2.5 s. Each cycle holds the start
// position for 1 s, moves to the turning point in 0.75 s and back in 0.75 s. The angles reach
// 8° beyond the profile's start and end, so counting and calibration see full repetitions.
import { exercises, torso } from '../../../shared/exercises.js'

const CYCLE = 2.5
const HOLD = 1
const MOVE = (CYCLE - HOLD) / 2
const VISIBILITY = 0.99

// Share of the way from start to turning point at cycle phase s (seconds).
function progress(s) {
  if (s < HOLD) return 0
  if (s < HOLD + MOVE) return (1 - Math.cos((Math.PI * (s - HOLD)) / MOVE)) / 2
  return (1 + Math.cos((Math.PI * (s - HOLD - MOVE)) / MOVE)) / 2
}

// Standing pose in units of the image height, x around the centre.
const STANDING = {
  0: [0, 0.12],
  2: [-0.01, 0.11],
  5: [0.01, 0.11],
  11: [0, 0.25],
  13: [0, 0.4],
  15: [0, 0.52],
  23: [0, 0.55],
  25: [0, 0.72],
  27: [0, 0.88],
  29: [0, 0.92],
  31: [0.04, 0.93],
}

// Bend the knee with a planted foot. The shin and thigh inclinations add up
// to the supplement of the knee angle measured by the real counter.
function squat(px, h, theta, depth) {
  const offset = (point, dx, dy) => ({ x: point.x + h * dx, y: point.y + h * dy })
  const bone = (point, degrees, length) => {
    const angle = degrees * Math.PI / 180
    return offset(point, Math.sin(angle) * length, -Math.cos(angle) * length)
  }
  const shin = 5 + 21 * depth
  px[29] = offset(px[27], -0.035, 0.045)
  px[31] = offset(px[27], 0.115, 0.045)
  px[25] = bone(px[27], shin, 0.23)
  px[23] = bone(px[25], shin + theta - 180, 0.245)
  px[11] = bone(px[23], 7 + 26 * depth, 0.28)
  px[13] = offset(px[11], 0.085, 0.15)
  px[15] = offset(px[11], 0.155, 0.015)
  px[0] = offset(px[11], 0.078, -0.095)
  px[2] = px[5] = offset(px[0], -0.015, -0.016)
}

function pose(id, seconds, w, h) {
  const e = exercises[id] ?? exercises.curl
  const dir = Math.sign(e.end - e.start) || 1
  const low = e.start - dir * 8,
    high = e.end + dir * 8
  const depth = progress(((seconds % CYCLE) + CYCLE) % CYCLE)
  const theta = low + (high - low) * depth
  const px = {}
  for (let i = 0; i < 33; i++) {
    const [x, y] = STANDING[i] ?? [0, 0.3]
    px[i] = { x: w / 2 + x * h, y: y * h }
  }
  const rad = (Math.PI / 180) * theta
  if (id === 'goblet') {
    squat(px, h, theta, depth)
  } else if (e.joints === torso) {
    // The torso angle is the incline of hip → shoulder against the horizontal.
    const hip = px[23]
    px[11] = { x: hip.x - 0.3 * h * Math.cos(rad), y: hip.y - 0.3 * h * Math.sin(rad) }
  } else {
    // Rotate the outer point c around the vertex b so that the angle a–b–c is theta.
    const [a, b, c] = e.joints
    const length = Math.hypot(px[c].x - px[b].x, px[c].y - px[b].y)
    const ux = px[a].x - px[b].x,
      uy = px[a].y - px[b].y,
      norm = Math.hypot(ux, uy)
    const angle = Math.min(179, Math.max(1, theta)) * (Math.PI / 180)
    const cos = Math.cos(angle),
      sin = Math.sin(angle)
    px[c] = {
      x: px[b].x + (length * (ux * cos - uy * sin)) / norm,
      y: px[b].y + (length * (ux * sin + uy * cos)) / norm,
    }
  }
  // The right side mirrors the left one, so either side choice finds the joints.
  for (const i of [11, 13, 15, 23, 25, 27, 29, 31]) px[i + 1] = { ...px[i] }
  return Array.from({ length: 33 }, (_, i) => ({
    x: px[i].x / w,
    y: px[i].y / h,
    z: 0,
    visibility: VISIBILITY,
  }))
}

export function scriptedPose(current) {
  let origin = null
  return {
    detectForVideo(source, t) {
      origin ??= t
      const w = source.videoWidth || source.width || 720,
        h = source.videoHeight || source.height || 1280
      // The documentation camera freezes at the bottom of the squat.
      const camera = globalThis.__replensScreenshot
      const seconds = camera ? HOLD + MOVE : (t - origin) / 1000
      const points = pose(current(), seconds, w, h)
      if (camera) camera.points = points
      return { landmarks: [points] }
    },
    close() {},
  }
}
