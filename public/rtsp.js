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

export async function readCamera(url, fingerprint, signal, onFrame) {
  const response = await fetch('/api/rtsp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-RepLens': '1' },
    body: JSON.stringify({ url, fingerprint }),
    signal,
    cache: 'no-store',
    redirect: 'error',
  })
  if (response.status === 409) {
    throw Object.assign(Error('Zertifikat prüfen'), {
      fingerprint: response.headers.get('X-Certificate-SHA256'),
    })
  }
  if (!response.ok)
    throw Error(
      {
        400: 'Bitte eine RTSP- oder RTSPS-Adresse aus dem lokalen Netz einfügen.',
        403: 'Öffne RepLens direkt über die lokale Adresse im Terminal.',
        429: 'Zu viele Verbindungen. Schließe eine andere Vorschau.',
        503: 'FFmpeg konnte nicht starten. Prüfe die lokale Installation.',
        525: 'Die verschlüsselte Verbindung ist fehlgeschlagen. Prüfe Kamera, Port und Zertifikat.',
        504: 'Keine Videodaten. Prüfe die Kamera und den Stream-Link.',
      }[response.status] || 'Kein Kamerabild. Prüfe Stream-Link und Freigabe der Kamera.',
    )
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
