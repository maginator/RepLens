import { createHash } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { VaultError } from './vault.js'
import { serverScope } from '../shared/preferences.js'
import { fail, saveWorkout as append } from './workout.js'
import { isPrivateIPv4 } from './network.js'
const text = (v) => (typeof v === 'string' ? v.slice(0, 160) : '')
const number = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]']
const TOKEN = /^ogt_[a-zA-Z0-9_-]{43}$/

export async function checkOpenGymBase(base, { allowHttp = false, resolve = lookup } = {}) {
  let url
  try {
    url = new URL(base)
  } catch {
    fail(400)
  }
  if (url.username || url.password || url.search || url.hash) fail(400)
  if (url.protocol === 'https:') return url
  if (url.protocol !== 'http:') fail(400)
  if (LOOPBACK.includes(url.hostname)) return url
  if (!allowHttp) fail(400)
  if (isPrivateIPv4(url.hostname)) return url
  // Only bare names such as "opengym" (Docker, home network DNS) are resolved, and the
  // answer must be private. This runs before every request.
  if (url.hostname.includes('.') || url.hostname.includes(':')) fail(400)
  let found
  try {
    found = await resolve(url.hostname, { family: 4 })
  } catch {
    fail(400)
  }
  const list = Array.isArray(found) ? found : [found]
  const addresses = list.map((item) => (typeof item === 'string' ? item : item?.address))
  if (!addresses.length || !addresses.every(isPrivateIPv4)) fail(400)
  return url
}

async function client({ base, token }, request, options) {
  if (typeof token !== 'string' || !TOKEN.test(token)) fail(400)
  return async (route, body) => {
    // Checked again before every request, because one client makes several (me, data, PUT data).
    // Residual risk: fetch resolves the name itself, so a rebinding answer between check and
    // connect is not excluded; pinning the address would need a custom dispatcher (new dependency).
    const url = await checkOpenGymBase(base, options)
    const path = url.pathname.replace(/\/+$/, '') + '/api/token/'
    const endpoint = new URL(url)
    endpoint.pathname = path + route
    const response = await request(endpoint, {
      method: body ? 'PUT' : 'GET',
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) {
      await response.body?.cancel()
      fail([400, 401, 403, 404, 409, 413, 429].includes(response.status) ? response.status : 502)
    }
    if (!response.headers.get('content-type')?.includes('application/json')) fail(502)
    const chunks = []
    let size = 0
    for await (const part of response.body) {
      size += part.length
      if (size > 16 * 1024 * 1024) fail(413)
      chunks.push(part)
    }
    return JSON.parse(Buffer.concat(chunks).toString())
  }
}
export async function saveWorkout(input, request = fetch, options) {
  return append(input.session, await client(input, request, options))
}
export async function getPlans(input, request = fetch, options) {
  const { state } = await (await client(input, request, options))('data')
  if (!state || state.routines === null) return { routines: [] }
  if (!Array.isArray(state.routines)) fail(403)
  const names = new Map((state.customEx || []).map((item) => [item.id, text(item.n)]))
  const schedule = (map) =>
    Object.fromEntries(
      Object.entries(map || {})
        .filter(([k]) => /^([0-6]|\d{4}-\d\d-\d\d)$/.test(k))
        .map(([k, v]) => [k, text(v)]),
    )
  return {
    unit: state.unit === 'lb' ? 'lb' : 'kg',
    week: schedule(state.week),
    dayPlan: schedule(state.dayPlan),
    routines: state.routines
      .filter((r) => r?.id && Array.isArray(r.ex))
      .map((r) => ({
        id: text(r.id),
        name: text(r.name),
        ex: r.ex.filter(Boolean).map((e) => ({
          id: text(e.id),
          name: names.get(e.id) || text(e.n) || text(e.name),
          sets: number(e.sets),
          reps: number(e.reps),
          repsMin: number(e.repsMin),
          sec: number(e.sec),
          weight: number(e.weight),
          dbLoad: text(e.dbLoad) || text(state.dbLoad?.[e.id]?.mode),
          mode: text(e.mode),
          side: e.side === true,
          bodyweight: e.bodyweight === true,
          complex: !!(e.pyramid?.length || e.backoff),
        })),
      })),
  }
}

const ERRORS = { 400: 'invalid', 401: 'unauthorized', 403: 'forbidden', 404: 'not-found', 413: 'too-large' }

function sendError(reply, error) {
  if (error instanceof VaultError) return reply.code(409).send({ error: 'secret-unreadable' })
  const status = Number.isInteger(error?.status) ? error.status : 502
  return reply.code(status).send({ error: ERRORS[status] ?? `opengym-${status}` })
}

// A new vault nonce changes this opaque identifier even when only the token changes.
function destination(row) {
  return { base: row.base, version: createHash('sha256').update(row.token_sealed).digest('hex') }
}

export function createOpenGym({ db, vault, config, deps = {}, drafts }) {
  const request = deps.request ?? fetch
  const options = { allowHttp: config.opengymAllowHttp, resolve: deps.resolve ?? lookup }

  return async function openGymRoutes(app) {
    const guard = { preHandler: app.requireSession }
    const guarded = (handler) => async (req, reply) => {
      try {
        return await handler(req, reply)
      } catch (error) {
        if (error?.notConfigured) return reply.code(409).send({ error: 'not-configured' })
        // A failed connection (refused, DNS, TLS, timeout) has no status. Only its code is
        // logged, never the address or the token.
        if (!(error instanceof VaultError) && !Number.isInteger(error?.status)) {
          const code = String(error?.cause?.code ?? error?.name ?? 'Error').slice(0, 64)
          req.log.warn({ code }, `openGym-Anfrage fehlgeschlagen (${code}).`)
        }
        return sendError(reply, error)
      }
    }
    // The token is opened only for one call and never leaves the server.
    const missing = () => Object.assign(Error(), { status: 409, notConfigured: true })
    const load = () => {
      const row = db.prepare('SELECT base, token_sealed, scope FROM opengym WHERE id = 1').get()
      if (!row) throw missing()
      return { row, input: { base: row.base, token: vault.open(row.token_sealed) } }
    }

    app.get('/api/opengym', guard, guarded(async () => {
      const row = db.prepare('SELECT base, scope, token_sealed FROM opengym WHERE id = 1').get()
      if (!row) return { configured: false }
      return { configured: true, ...destination(row), scope: row.scope, insecure: new URL(row.base).protocol === 'http:' }
    }))

    app.put('/api/opengym', { ...guard, bodyLimit: 4096 }, guarded(async (req) => {
      const { base, token } = req.body ?? {}
      if (typeof base !== 'string' || typeof token !== 'string') fail(400)
      const api = await client({ base, token }, request, options)
      await api('me')
      const url = new URL(base)
      const scope = await serverScope(base)
      const sealed = vault.seal(token)
      db.prepare('INSERT OR REPLACE INTO opengym (id, base, token_sealed, scope) VALUES (1, ?, ?, ?)').run(
        base,
        sealed,
        scope,
      )
      return { configured: true, ...destination({base,token_sealed:sealed}), scope, insecure: url.protocol === 'http:' }
    }))

    app.delete('/api/opengym', guard, guarded(async () => {
      db.prepare('DELETE FROM opengym WHERE id = 1').run()
      return { configured: false }
    }))

    app.post('/api/opengym/test', guard, guarded(async () => {
      const { input } = load()
      const me = await (await client(input, request, options))('me')
      return { ok: true, scopes: me?.token?.scopes ?? {} }
    }))

    app.get('/api/opengym/plans', guard, guarded(async () => {
      const { row, input } = load()
      return { ...(await getPlans(input, request, options)), scope: row.scope, destination: destination(row) }
    }))

    app.post('/api/opengym/workout', { ...guard, bodyLimit: 131072 }, guarded(async (req, reply) => {
      const { row, input } = load()
      const { version, session } = req.body ?? {}
      if (version !== destination(row).version)
        return reply.code(409).send({ error: 'destination-changed' })
      return drafts.send(req.body, reply, () => saveWorkout({ ...input, session }, request, options))
    }))
  }
}
