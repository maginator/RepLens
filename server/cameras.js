import { randomUUID } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { VaultError } from './vault.js'
import { cameraUrl, decode, streamCamera } from './rtsp.js'
import { inspectCertificate } from './certificate.js'

const FRAMES = ['original', 'portrait', 'left', 'right']
const invalid = () => Object.assign(Error(), { status: 400, code: 'invalid' })
const invalidLink = () => Object.assign(Error(), { status: 400, code: 'invalid-link' })

function name(value) {
  if (typeof value !== 'string') throw invalid()
  const text = value.trim()
  if (!text || text.length > 80) throw invalid()
  return text
}

function frame(value) {
  if (!FRAMES.includes(value)) throw invalid()
  return value
}

export function createCameras({ db, vault, deps = {} }) {
  const open = deps.openCamera ?? decode
  const inspect = deps.inspect ?? inspectCertificate
  const resolve = deps.resolve ?? lookup
  const timeouts = deps.timeouts
  const limiter = { active: 0 }

  return async function cameraRoutes(app) {
    const guard = { preHandler: app.requireSession }
    const guarded = (handler) => async (req, reply) => {
      try {
        return await handler(req, reply)
      } catch (error) {
        if (reply.sent) return reply
        if (error instanceof VaultError) return reply.code(409).send({ error: 'secret-unreadable' })
        if (error?.status === 400) return reply.code(400).send({ error: error.code })
        if (error?.status === 404) return reply.code(404).send({ error: 'not-found' })
        req.log.error({ err: { message: error?.message } }, 'camera route failed')
        return reply.code(500).send({ error: 'internal' })
      }
    }
    const find = (id) => {
      const row = db.prepare('SELECT * FROM cameras WHERE id = ?').get(id)
      if (!row) throw Object.assign(Error(), { status: 404 })
      return row
    }
    const checkLink = async (link) => {
      try {
        await cameraUrl(link, resolve)
      } catch {
        throw invalidLink()
      }
      return link
    }

    app.get('/api/cameras', guard, guarded(async () =>
      db.prepare('SELECT * FROM cameras ORDER BY position, rowid').all().map((row) => {
        let secure = null
        try {
          secure = vault.open(row.link_sealed).toLowerCase().startsWith('rtsps:')
        } catch (error) {
          if (!(error instanceof VaultError)) throw error
        }
        return { id: row.id, name: row.name, secure, trusted: Boolean(row.fingerprint), frame: row.frame, position: row.position }
      }),
    ))

    app.post('/api/cameras', { ...guard, bodyLimit: 8192 }, guarded(async (req, reply) => {
      const body = req.body ?? {}
      const label = name(body.name)
      const picked = body.frame === undefined ? 'original' : frame(body.frame)
      const link = await checkLink(body.link)
      const id = randomUUID()
      const { next } = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next FROM cameras').get()
      db.prepare('INSERT INTO cameras (id, name, link_sealed, frame, position) VALUES (?, ?, ?, ?, ?)').run(
        id,
        label,
        vault.seal(link),
        picked,
        next,
      )
      return reply.code(201).send({ id })
    }))

    app.patch('/api/cameras/:id', { ...guard, bodyLimit: 8192 }, guarded(async (req) => {
      const row = find(req.params.id)
      const body = req.body ?? {}
      const next = { name: row.name, frame: row.frame, position: row.position, link_sealed: row.link_sealed, fingerprint: row.fingerprint, pem: row.pem }
      if (body.name !== undefined) next.name = name(body.name)
      if (body.frame !== undefined) next.frame = frame(body.frame)
      if (body.position !== undefined) {
        if (!Number.isInteger(body.position) || body.position < 0) throw invalid()
        next.position = body.position
      }
      if (body.link !== undefined) {
        next.link_sealed = vault.seal(await checkLink(body.link))
        next.fingerprint = null
        next.pem = null
      }
      db.prepare('UPDATE cameras SET name = ?, frame = ?, position = ?, link_sealed = ?, fingerprint = ?, pem = ? WHERE id = ?').run(
        next.name,
        next.frame,
        next.position,
        next.link_sealed,
        next.fingerprint,
        next.pem,
        row.id,
      )
      return { id: row.id }
    }))

    app.delete('/api/cameras/:id', guard, guarded(async (req) => {
      db.prepare('DELETE FROM cameras WHERE id = ?').run(find(req.params.id).id)
      return { ok: true }
    }))

    app.get('/api/cameras/:id/link', guard, guarded(async (req) => ({ link: vault.open(find(req.params.id).link_sealed) })))

    app.post('/api/cameras/:id/trust', { ...guard, bodyLimit: 4096 }, guarded(async (req, reply) => {
      const row = find(req.params.id)
      const link = vault.open(row.link_sealed)
      let url
      try {
        url = await cameraUrl(link, resolve)
      } catch {
        throw invalidLink()
      }
      if (!url.startsWith('rtsps:')) throw invalid()
      let cert
      try {
        cert = await inspect(url, new URL(link).hostname)
      } catch {
        return reply.code(525).send({ error: 'certificate' })
      }
      if (!cert.fingerprint) return { trusted: false }
      if (cert.fingerprint !== req.body?.fingerprint) {
        return reply.code(409).header('X-Certificate-SHA256', cert.fingerprint).send({ error: 'fingerprint' })
      }
      db.prepare('UPDATE cameras SET fingerprint = ?, pem = ? WHERE id = ?').run(cert.fingerprint, cert.pem ?? null, row.id)
      return { trusted: true }
    }))

    app.delete('/api/cameras/:id/trust', guard, guarded(async (req) => {
      db.prepare('UPDATE cameras SET fingerprint = NULL, pem = NULL WHERE id = ?').run(find(req.params.id).id)
      return { trusted: false }
    }))

    app.post('/api/cameras/:id/stream', guard, guarded(async (req, reply) => {
      const row = find(req.params.id)
      const link = vault.open(row.link_sealed)
      await streamCamera({
        link,
        trust: row.fingerprint ? { fingerprint: row.fingerprint } : null,
        open,
        inspect,
        limiter,
        reply,
        resolve,
        ...(timeouts ? { timeouts } : {}),
      })
      return reply
    }))
  }
}
