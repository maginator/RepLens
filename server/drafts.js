import { createHash } from 'node:crypto'
import { exercises } from '../shared/exercises.js'

const workoutId = /^replens-[a-f0-9-]{36}$/
const revision = (n) => Number.isSafeInteger(n) && n >= 0
const conflict = (reply) => reply.code(409).send({ error: 'draft-changed' })

// Store the last completed sets and the UI selection, never the stream or frame data.
function validDraft(draft) {
  return (
    draft &&
    Array.isArray(draft.sets) &&
    draft.sets.length > 0 &&
    draft.sets.every(
      (row) =>
        row &&
        Object.hasOwn(exercises, row.id) &&
        Array.isArray(row.reps) &&
        Number.isFinite(row.count) &&
        Number.isFinite(row.detected) &&
        Number.isFinite(row.duration) &&
        ['kg', 'lb'].includes(row.unit) &&
        typeof row.planTitle === 'string',
    ) &&
    typeof draft.selection?.exercise === 'string' &&
    (!draft.plan || (Array.isArray(draft.plan.routine?.ex) && ['kg', 'lb'].includes(draft.plan.unit)))
  )
}

export function createDrafts({ db, vault }) {
  const find = db.prepare('SELECT * FROM drafts WHERE id = ?')
  const remove = db.prepare('DELETE FROM drafts WHERE id = ? AND revision = ?')
  const sending = new Set()
  // Keep only digests for recent responses lost between this server and the browser.
  // A discarded draft has no receipt and must never be uploaded by another tab.
  const receipts = new Map()
  const read = (row) => JSON.parse(vault.open(row.payload))
  const routes = async (app) => {
    const guard = { preHandler: app.requireSession }
    app.get('/api/drafts', guard, async () =>
      db.prepare('SELECT id, revision, updated, count FROM drafts ORDER BY updated DESC').all(),
    )
    app.get('/api/drafts/:id', guard, async (req, reply) => {
      const row = find.get(req.params.id)
      if (!row) return reply.code(404).send({ error: 'missing' })
      try {
        return { revision: row.revision, draft: read(row) }
      } catch {
        return reply.code(409).send({ error: 'secret-unreadable' })
      }
    })
    app.put('/api/drafts/:id', { ...guard, bodyLimit: 4 * 1024 * 1024 }, async (req, reply) => {
      const { id } = req.params
      const { revision: base, mutation, draft } = req.body ?? {}
      if (
        !workoutId.test(id) ||
        !revision(base) ||
        typeof mutation !== 'string' ||
        !/^[a-f0-9-]{36}$/.test(mutation) ||
        !validDraft(draft)
      )
        return reply.code(400).send({ error: 'invalid' })
      if (sending.has(id) || receipts.has(id)) return conflict(reply)
      const current = find.get(id)
      // A retry after a lost response must not create another revision.
      if (current?.mutation === mutation) return { revision: current.revision }
      if ((current?.revision ?? 0) !== base) return conflict(reply)
      db.prepare(
        `INSERT INTO drafts (id,revision,mutation,updated,count,payload) VALUES (?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, mutation=excluded.mutation,
          updated=excluded.updated, count=excluded.count, payload=excluded.payload`,
      ).run(id, base + 1, mutation, Date.now(), draft.sets.length, vault.seal(JSON.stringify(draft)))
      return { revision: base + 1 }
    })
    app.delete('/api/drafts/:id', guard, async (req, reply) => {
      const { id } = req.params
      const base = req.body?.revision
      if (sending.has(id) || !revision(base)) return conflict(reply)
      if (!remove.run(id, base).changes && find.get(id)) return conflict(reply)
      return { ok: true }
    })
  }
  async function send({ session, version, revision: base }, reply, upload) {
    const id = session?.id
    if (!workoutId.test(id) || !revision(base)) return reply.code(400).send({ error: 'invalid' })
    const current = find.get(id)
    const receipt = createHash('sha256')
      .update(JSON.stringify([version, base, session]))
      .digest('hex')
    if (!current && receipts.get(id) === receipt) return { ok: true, duplicate: true }
    if (sending.has(id) || current?.revision !== base) return conflict(reply)
    sending.add(id)
    try {
      const result = await upload()
      if (result.ok) {
        remove.run(id, base)
        receipts.set(id, receipt)
        if (receipts.size > 128) receipts.delete(receipts.keys().next().value)
      }
      return result
    } finally {
      sending.delete(id)
    }
  }
  return { routes, send }
}
