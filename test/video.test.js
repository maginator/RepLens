import test from 'node:test'
import assert from 'node:assert/strict'
import { frameGeometry, requestPortrait } from '../shared/camera.js'
import { readFileSync } from 'node:fs'
test('The default keeps all edges of every camera format', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')
  assert.match(html, /id="format"[^>]*>\s*<option value="original"/)
  for (const [w, h] of [
    [1920, 1080],
    [720, 1280],
    [640, 480],
  ]) {
    const g = frameGeometry(w, h, 'original')
    assert.deepEqual([g.x, g.y, g.width, g.height], [0, 0, w, h])
  }
})
test('Rotation never zooms, center cropping only happens on request', () => {
  for (const mode of ['left', 'right']) {
    const g = frameGeometry(1280, 720, mode)
    assert.deepEqual([g.width, g.height, g.sw, g.sh], [720, 1280, 1280, 720])
  }
  assert.equal(frameGeometry(1280, 720, 'portrait').width, 405)
})
test('9:16 request cannot crop an unsupported virtual camera', async () => {
  const track = {
    getSettings: () => ({ width: 1920, height: 1080 }),
    async applyConstraints(c) {
      assert.equal(c.resizeMode.exact, 'none')
      throw Object.assign(Error(), { name: 'OverconstrainedError' })
    },
  }
  assert.equal(await requestPortrait(track), false)
})
test('Accept actual portrait dimensions', async () => {
  let settings = { width: 1920, height: 1080 }
  const track = {
    getSettings: () => settings,
    async applyConstraints(c) {
      settings = { width: c.width.exact, height: c.height.exact }
    },
  }
  assert.equal(await requestPortrait(track), true)
  assert.deepEqual(settings, { width: 720, height: 1280 })
})
