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
