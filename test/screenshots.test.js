import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// The screenshots must show the current interface: a build left behind by `npm run e2e`
// would otherwise be captured silently.
test('the screenshot script always rebuilds the e2e interface', () => {
  const source = readFileSync(new URL('../e2e/screenshots.mjs', import.meta.url), 'utf8')
  assert.match(source, /spawnSync\('npm', \['run', 'build:e2e'\]/)
  assert.doesNotMatch(source, /existsSync\([^)]*dist\/e2e/)
})

test('the simulated squat plants the foot, moves the hip back and holds the weight in front', async () => {
  const { scriptedPose } = await import('../web/src/lib/scripted-pose.js')
  const tracker = scriptedPose(() => 'goblet')
  const image = { width: 640, height: 480 }
  const standing = tracker.detectForVideo(image, 0).landmarks[0]
  const bottom = tracker.detectForVideo(image, 1750).landmarks[0]
  for (const i of [27, 29, 31]) assert.deepEqual(bottom[i], standing[i])
  assert.ok(bottom[23].x < standing[23].x && bottom[23].y > standing[23].y)
  assert.ok(bottom[15].x > bottom[11].x && bottom[15].y < bottom[13].y)
})
