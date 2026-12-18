import { inspectCertificate, certificateOptions } from './certificate.js'
import { spawn } from 'node:child_process'
import { lookup } from 'node:dns/promises'
import { isIPv4 } from 'node:net'

export async function cameraUrl(raw, resolve = lookup) {
  if (
    typeof raw !== 'string' ||
    raw.length > 2048 ||
    !/^rtsps?:\/\//i.test(raw) ||
    /[\s\x00-\x1f\x7f'\\#]/.test(raw)
  )
    throw Error()
  const url = new URL(raw)
  if (!/^[a-z0-9.-]+$/i.test(url.hostname) || url.port === '0') throw Error()
  const host = isIPv4(url.hostname)
    ? url.hostname
    : (await resolve(url.hostname, { family: 4 })).address
  if (!isIPv4(host) || !/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host)) throw Error()
  url.hostname = host
  // Protect interleaves RTP over TLS. Request that mode without the extra SRTP layer.
  if (url.protocol === 'rtsps:' && url.port === '7441' && url.searchParams.has('enableSrtp')) {
    url.search = url.search
      .slice(1)
      .split('&')
      .filter((v) => v !== 'enableSrtp')
      .join('&')
  }
  return url.href
}

export function decode(url, cert) {
  if (url.startsWith('rtsps:') && !cert) throw Error()
  const trust = cert ? certificateOptions(cert) : null
  // A single, validated ffconcat entry keeps stream tokens out of process arguments.
  const child = spawn(
    'ffmpeg',
    [
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'error',
      '-protocol_whitelist',
      'pipe,rtp,tcp,rtsp,rtsps,srtp,tls',
      '-f',
      'concat',
      '-safe',
      '0',
      '-analyzeduration',
      '500000',
      '-probesize',
      '2000000',
      '-i',
      'pipe:0',
      '-map',
      '0:v:0',
      '-an',
      '-sn',
      '-dn',
      '-vf',
      'fps=15,scale=w=min(1280\\,iw):h=min(1280\\,ih):force_original_aspect_ratio=decrease:force_divisible_by=2',
      '-threads',
      '2',
      '-c:v',
      'mjpeg',
      '-q:v',
      '4',
      '-f',
      'image2pipe',
      'pipe:1',
    ],
    { stdio: ['pipe', 'pipe', 'ignore'] },
  )
  if (trust) child.once('close', trust.dispose)
  child.stdin.on('error', () => {})
  child.stdin.end(
    [
      'ffconcat version 1.0',
      "file '" + url + "'",
      ...(trust?.options || []),
      'option rtsp_transport tcp',
      'option allowed_media_types video',
      'option timeout 6000000',
      'option analyzeduration 500000',
      'option probesize 2000000',
      '',
    ].join('\n'),
  )
  return child
}

export const STREAM_TIMEOUTS = { first: 15000, between: 8000 }

// Streams one camera as MJPEG into a hijacked Fastify reply. The status code stays open
// (400/409/429/502/503/504/525) until the first byte is written.
export async function streamCamera({
  link,
  trust = null,
  open = decode,
  inspect = inspectCertificate,
  limiter,
  reply,
  resolve = lookup,
  timeouts = STREAM_TIMEOUTS,
}) {
  const res = reply.raw
  const headers = reply.getHeaders()
  reply.hijack()
  res.on('error', () => {})
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
  res.setHeader('Cache-Control', 'no-store')
  const fail = (status) => {
    if (!res.headersSent) res.writeHead(status)
    res.end()
  }
  let url
  try {
    url = await cameraUrl(link, resolve)
  } catch {
    return fail(400)
  }
  if (res.destroyed) return
  if (limiter.active >= 2) return fail(429)
  let cert
  if (url.startsWith('rtsps:')) {
    try {
      cert = await inspect(url, new URL(link).hostname)
    } catch {
      return fail(525)
    }
    if (res.destroyed) return
    if (cert.fingerprint && cert.fingerprint !== trust?.fingerprint) {
      res.setHeader('X-Certificate-SHA256', cert.fingerprint)
      return fail(409)
    }
    if (limiter.active >= 2) return fail(429)
  }
  let child
  try {
    child = open(url, cert)
  } catch {
    return fail(503)
  }
  limiter.active++
  let released = false
  const release = () => {
    if (!released) {
      released = true
      limiter.active--
    }
  }
  const stop = () => {
    if (child.exitCode === null && !child.killed) child.kill('SIGKILL')
    // A paused stdout is never read to EOF, so 'close' would not follow the kill.
    child.stdout.destroy()
    release()
  }
  let timeout
  const reset = (ms) => {
    clearTimeout(timeout)
    timeout = setTimeout(() => {
      stop()
      fail(504)
    }, ms)
  }
  reset(timeouts.first)
  res.once('close', () => {
    clearTimeout(timeout)
    stop()
  })
  child.once('error', () => fail(503))
  child.once('close', () => {
    release()
    clearTimeout(timeout)
    if (!res.writableEnded && !res.destroyed) fail(502)
  })
  res.setHeader('Content-Type', 'application/octet-stream')
  // The single place that sees every chunk; a recorder attaches here later.
  child.stdout.on('data', (chunk) => {
    if (res.writableEnded || res.destroyed) return
    reset(timeouts.between)
    if (!res.write(chunk)) {
      // Backpressure: a paused decoder stops resetting the timer, so a stalled client still ends in 504.
      child.stdout.pause()
      res.once('drain', () => child.stdout.resume())
    }
  })
}
