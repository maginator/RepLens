import { openGymRequest } from './opengym.js'
import { rtspHandler } from './rtsp.js'
import http from 'node:http'
import { createReadStream, readdirSync, statSync } from 'node:fs'
import { extname, resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
const root = fileURLToPath(new URL('./public/', import.meta.url))
const sharedRoot = fileURLToPath(new URL('./shared/', import.meta.url))
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
}
function assets() {
  const map = new Map()
  for (const sub of ['', 'vendor/']) {
    for (const entry of readdirSync(join(root, sub), { withFileTypes: true })) {
      if (entry.isFile() && types[extname(entry.name)] && !entry.name.startsWith('.')) {
        map.set('/' + sub + entry.name, join(root, sub, entry.name))
      }
    }
  }
  for (const entry of readdirSync(sharedRoot, { withFileTypes: true })) {
    if (entry.isFile() && extname(entry.name) === '.js')
      map.set('/shared/' + entry.name, join(sharedRoot, entry.name))
  }
  map.set('/', map.get('/index.html'))
  return map
}
export function createServer(openCamera, inspect) {
  const receive = rtspHandler(openCamera, inspect)
  const files = assets()
  return http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Permissions-Policy', 'microphone=(), camera=(self), display-capture=()')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    )
    if (req.url === '/api/opengym' || req.url === '/api/workout') return openGymRequest(req, res)
    if (req.url === '/api/rtsp') return receive(req, res)
    if (!['GET', 'HEAD'].includes(req.method))
      return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    const file = files.get(req.url.split('?')[0])
    if (!file) return res.writeHead(404).end()
    res.writeHead(200, {
      'Content-Type': types[extname(file)],
      'Content-Length': statSync(file).size,
      'Cache-Control': 'no-cache',
    })
    if (req.method === 'HEAD') return res.end()
    createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res)
  })
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4318)
  const server = createServer()
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE')
      console.error(
        'Port belegt. Falls RepLens schon läuft, öffne das vorhandene Fenster. Alternativ einen anderen PORT wählen.',
      )
    else console.error(err.message)
    process.exitCode = 1
  })
  server.listen(port, '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + server.address().port
    console.log('RepLens läuft unter ' + url + '\nZum Beenden Ctrl+C drücken.')
    if (process.platform === 'darwin' && process.argv.includes('--open'))
      spawn('/usr/bin/open', [url], { stdio: 'ignore' }).on('error', () =>
        console.log('Bitte Adresse im Browser öffnen.'),
      )
  })
}
