import { fail, saveWorkout as append } from './workout.js'
const text = (v) => (typeof v === 'string' ? v.slice(0, 160) : '')
const number = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)
function client({ base, token }, request) {
  let url
  try {
    url = new URL(base)
  } catch {
    fail(400)
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^ogt_[a-zA-Z0-9_-]{43}$/.test(token) ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
  )
    fail(400)
  const path = url.pathname.replace(/\/+$/, '') + '/api/token/'
  return async (route, body) => {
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
export async function saveWorkout(input, request = fetch) {
  return append(input.session, client(input, request))
}
export async function getPlans(input, request = fetch) {
  const { state } = await client(input, request)('data')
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
export async function openGymRequest(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.writeHead(405).end()
  const host = req.headers.host
  if (
    !['127.0.0.1', 'localhost'].some((h) => host === h + ':' + req.socket.localPort) ||
    req.headers.origin !== 'http://' + host ||
    req.headers['x-replens'] !== '1' ||
    req.headers['content-type'] !== 'application/json'
  )
    return res.writeHead(403).end()
  try {
    const write = req.url === '/api/workout'
    let body = ''
    for await (const chunk of req) {
      if (body.length + chunk.length > (write ? 131072 : 4096)) return res.writeHead(413).end()
      body += chunk
    }
    const data = await (write ? saveWorkout : getPlans)(JSON.parse(body))
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
  } catch (err) {
    res.writeHead(err.status || 502).end()
  }
}
