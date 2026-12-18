import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from '../server.js'
import { cameraUrl } from '../rtsp.js'
import { jpegFrames } from '../public/rtsp.js'

test('RTSP links stay on the LAN, keep credentials and cannot add ffconcat directives', async () => {
  const valid = 'rtsp://user:p%40ss@192.168.1.1:7447/Example?x=3'
  assert.equal(await cameraUrl(valid), valid)
  assert.equal(
    await cameraUrl('rtsp://protect.local:7447/Test', async () => ({ address: '10.0.0.5' })),
    'rtsp://10.0.0.5:7447/Test',
  )
  for (const bad of [
    'file:///tmp/test',
    'rtsps://127.0.0.1/test',
    'rtsps://8.8.8.8/test',
    'rtsp://127.0.0.1/test',
    'rtsp://172.32.0.1/test',
    'rtsp://8.8.8.8/live',
    'rtsp://169.254.1.2/',
    'rtsp://10.0.0.1/\nfile bad',
    "rtsp://10.0.0.1/test'",
    'rtsp://10.0.0.1/\\',
    'rtsp://8.8.8.8@192.168.0.1@8.8.8.8/live',
  ])
    await assert.rejects(cameraUrl(bad))
})
test('stream requires same-origin POST and never echoes a rejected link', async (t) => {
  const server = createServer().listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  const post = (origin, body) =>
    fetch(url + '/api/rtsp', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json', 'X-RepLens': '1' },
      body,
    })
  assert.equal((await post('https://example.com', '{}')).status, 403)
  const res = await post(url, JSON.stringify({ url: 'rtsp://127.0.0.1/secret' }))
  assert.equal(res.status, 400)
  assert.doesNotMatch(await res.text(), /secret/)
  assert.equal((await post(url, 'a'.repeat(5000))).status, 413)
})
test('FFmpeg frames survive arbitrary HTTP chunk boundaries', () => {
  const parse = jpegFrames()
  assert.deepEqual([...parse(Uint8Array.of(255, 216, 1, 255))], [])
  const frames = [...parse(Uint8Array.of(217, 255, 216, 2, 255, 217, 255))]
  assert.deepEqual(
    frames.map((f) => [...f]),
    [
      [255, 216, 1, 255, 217],
      [255, 216, 2, 255, 217],
    ],
  )
  assert.throws(() => [...parse(new Uint8Array(5 * 1024 * 1024))])
})

import { spawn } from 'node:child_process'
test(
  'aborting the preview stops its decoder and the response is never cached',
  { timeout: 5000 },
  async (t) => {
    let child
    const server = createServer(() => {
      child = spawn(process.execPath, [
        '-e',
        "process.stdout.write('frame');setInterval(()=>{},1000)",
      ])
      return child
    }).listen(0, '127.0.0.1')
    t.after(() => {
      child?.kill()
      server.closeAllConnections()
      server.close()
    })
    await once(server, 'listening')
    const origin = 'http://127.0.0.1:' + server.address().port
    const controller = new AbortController()
    const response = await fetch(origin + '/api/rtsp', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json', 'X-RepLens': '1' },
      body: JSON.stringify({ url: 'rtsp://192.168.1.1:7447/Example' }),
      signal: controller.signal,
    })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const reader = response.body.getReader()
    assert.equal(new TextDecoder().decode((await reader.read()).value), 'frame')
    const closed = once(child, 'close')
    controller.abort()
    await closed
    assert.ok(child.killed)
  },
)

test('Protect uses TLS and interleaved video without changing the secure port or stream key', async () => {
  const base = 'rtsps://10.0.0.5:7441/Example'
  assert.equal(await cameraUrl(base + '?enableSrtp'), base)
  assert.equal(await cameraUrl(base + '?enableSrtp&tag=a%20b'), base + '?tag=a%20b')
  assert.equal(
    await cameraUrl('rtsps://192.168.3.2:322/live?enableSrtp'),
    'rtsps://192.168.3.2:322/live?enableSrtp',
  )
})
test('self-signed certificate must be approved before starting a secure decoder', async (t) => {
  let opened = 0
  const fingerprint = 'AB:CD'
  const app = createServer(
    () => {
      opened++
      throw Error()
    },
    async () => ({ fingerprint }),
  ).listen(0, '127.0.0.1')
  t.after(() => app.close())
  await once(app, 'listening')
  const origin = 'http://127.0.0.1:' + app.address().port
  const post = (pin) =>
    fetch(origin + '/api/rtsp', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json', 'X-RepLens': '1' },
      body: JSON.stringify({ url: 'rtsps://10.1.2.3:7441/Test?enableSrtp', fingerprint: pin }),
    })
  for (const pin of ['', 'OLD']) {
    const res = await post(pin)
    assert.equal(res.headers.get('x-certificate-sha256'), fingerprint)
    assert.equal(res.status, 409)
    assert.equal(opened, 0)
  }
  assert.equal((await post(fingerprint)).status, 503)
  assert.equal(opened, 1)
})
