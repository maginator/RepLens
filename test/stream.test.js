import test from 'node:test'
import assert from 'node:assert/strict'
import { jpegFrames } from '../web/src/lib/stream.js'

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
