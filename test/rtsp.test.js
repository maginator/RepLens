import test from 'node:test'
import assert from 'node:assert/strict'
import { cameraUrl } from '../server/rtsp.js'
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

test('Protect uses TLS and interleaved video without changing the secure port or stream key', async () => {
  const base = 'rtsps://10.0.0.5:7441/Example'
  assert.equal(await cameraUrl(base + '?enableSrtp'), base)
  assert.equal(await cameraUrl(base + '?enableSrtp&tag=a%20b'), base + '?tag=a%20b')
  assert.equal(
    await cameraUrl('rtsps://192.168.3.2:322/live?enableSrtp'),
    'rtsps://192.168.3.2:322/live?enableSrtp',
  )
})
