import { createServer } from '../server.js'
import { once } from 'node:events'
import test from 'node:test'
import assert from 'node:assert/strict'
test('Only public assets, correct browser MIME types, no POST to static routes', async (t) => {
  const s = createServer().listen(0, '127.0.0.1')
  t.after(() => s.close())
  await once(s, 'listening')
  const url = 'http://127.0.0.1:' + s.address().port
  for (const [path, mime] of [
    ['/', 'text/html'],
    ['/app.js', 'text/javascript'],
    ['/vendor/vision.wasm', 'application/wasm'],
    ['/vendor/vision.mjs', 'text/javascript'],
    ['/vendor/pose.task', 'application/octet-stream'],
  ]) {
    const res = await fetch(url + path, { method: 'HEAD' })
    assert.equal(res.status, 200)
    assert.ok(res.headers.get('content-type').startsWith(mime))
  }
  assert.equal((await fetch(url + '/server.js')).status, 404)
  assert.equal((await fetch(url + '/', { method: 'POST' })).status, 405)
})
