// Camera stream from the server: plain JPEG frames that FFmpeg writes back to back.
// No DOM access at import time, so node:test can load jpegFrames.
import { t } from '../../../shared/i18n.js'

// FFmpeg generates plain JPEG frames with no embedded thumbnails.
// The end marker may straddle two reads, or a read can contain multiple frames.
export function jpegFrames() {
  const buffer = new Uint8Array(4 * 1024 * 1024)
  let n = 0
  return function* parse(chunk) {
    for (let i = 0; i < chunk.length; i++) {
      if (n === buffer.length) throw Error(t('stream.tooLarge'))
      buffer[n++] = chunk[i]
      if (chunk[i] === 217 && buffer[n - 2] === 255) {
        yield buffer.slice(0, n)
        n = 0
      }
    }
  }
}

const MESSAGES = {
  400: 'stream.badLink',
  404: 'stream.gone',
  429: 'stream.busy',
  503: 'stream.ffmpeg',
  525: 'stream.tls',
  504: 'stream.noData',
}

// Error of a failed stream request. fingerprint is set when the camera presents a
// certificate that is not trusted yet; status is the HTTP status (0 without an answer).
function streamError(status, message, extra = {}) {
  return Object.assign(Error(message), { status, ...extra })
}

// Streams stored camera cameraId until signal aborts. onFrame gets an ImageBitmap that is
// closed after the call. Rejects with a German message when the stream fails or ends.
export async function readCamera(cameraId, signal, onFrame) {
  let response
  try {
    response = await fetch('/api/cameras/' + encodeURIComponent(cameraId) + '/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      credentials: 'same-origin',
      signal,
      cache: 'no-store',
      redirect: 'error',
    })
  } catch (error) {
    if (signal.aborted) throw error
    throw streamError(0, t('errors.network'))
  }
  if (!response.ok) {
    let body = null
    try {
      body = await response.json()
    } catch {
      // the stream route answers most errors without a body
    }
    const fingerprint = response.headers.get('X-Certificate-SHA256')
    if (response.status === 409 && fingerprint)
      throw streamError(409, t('stream.checkCertificate'), { fingerprint })
    if (response.status === 409 && body?.error === 'secret-unreadable')
      throw streamError(409, t('stream.unreadable'), { error: body.error })
    throw streamError(
      response.status,
      t(MESSAGES[response.status] || 'stream.noImage'),
      { error: body?.error ?? null },
    )
  }
  const reader = response.body.getReader(),
    parse = jpegFrames()
  let latest,
    decoding = false,
    failed = false
  async function draw() {
    decoding = true
    try {
      while (latest && !signal.aborted) {
        const bytes = latest
        latest = null
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }))
        try {
          if (!signal.aborted) onFrame(bitmap)
        } finally {
          bitmap.close()
        }
      }
    } catch {
      failed = true
      await reader.cancel().catch(() => {})
    } finally {
      decoding = false
    }
  }
  while (!signal.aborted) {
    const { value, done } = await reader.read()
    if (done) break
    for (const frame of parse(value)) latest = frame
    if (latest && !decoding) void draw()
  }
  if (failed) throw Error(t('stream.decode'))
  if (!signal.aborted) throw Error(t('stream.interrupted'))
}
