// Camera stream from the server: plain JPEG frames that FFmpeg writes back to back.
// No DOM access at import time, so node:test can load jpegFrames.

// FFmpeg generates plain JPEG frames with no embedded thumbnails.
// The end marker may straddle two reads, or a read can contain multiple frames.
export function jpegFrames() {
  const buffer = new Uint8Array(4 * 1024 * 1024)
  let n = 0
  return function* parse(chunk) {
    for (let i = 0; i < chunk.length; i++) {
      if (n === buffer.length) throw Error('Videobild zu groß.')
      buffer[n++] = chunk[i]
      if (chunk[i] === 217 && buffer[n - 2] === 255) {
        yield buffer.slice(0, n)
        n = 0
      }
    }
  }
}

const MESSAGES = {
  400: 'Bitte eine RTSP- oder RTSPS-Adresse aus dem lokalen Netz einfügen.',
  404: 'Diese Kamera gibt es nicht mehr. Bitte eine andere wählen.',
  429: 'Zu viele Verbindungen. Schließe eine andere Vorschau.',
  503: 'FFmpeg konnte nicht starten. Prüfe die lokale Installation.',
  525: 'Die verschlüsselte Verbindung ist fehlgeschlagen. Prüfe Kamera, Port und Zertifikat.',
  504: 'Keine Videodaten. Prüfe die Kamera und den Stream-Link.',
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
    throw streamError(0, 'RepLens-Server nicht erreichbar.')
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
      throw streamError(409, 'Zertifikat prüfen', { fingerprint })
    if (response.status === 409 && body?.error === 'secret-unreadable')
      throw streamError(409, 'Der Link dieser Kamera kann nicht gelesen werden. Trage ihn unter Einstellungen neu ein.', { error: body.error })
    throw streamError(
      response.status,
      MESSAGES[response.status] || 'Kein Kamerabild. Prüfe Stream-Link und Freigabe der Kamera.',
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
  if (failed) throw Error('Videobild konnte nicht verarbeitet werden.')
  if (!signal.aborted) throw Error('RTSP-Verbindung unterbrochen. Bitte neu verbinden.')
}
