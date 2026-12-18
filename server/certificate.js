import { connect, checkServerIdentity } from 'node:tls'
import { isIP } from 'node:net'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Inspect only the public certificate. Never send a stream path or credentials
// until the local user has accepted the self-signed certificate.
export async function inspectCertificate(url, hostname) {
  const { hostname: host, port } = new URL(url)
  const socket = connect({
    host,
    port: Number(port || 322),
    servername: isIP(hostname) ? undefined : hostname,
    rejectUnauthorized: false,
    timeout: 5000,
  })
  socket.once('timeout', () => socket.destroy(Error('timeout')))
  try {
    await once(socket, 'secureConnect')
    if (socket.authorized) return { name: hostname }
    const cert = socket.getPeerCertificate()
    const leaf = socket.getPeerX509Certificate()
    if (
      !leaf ||
      leaf.issuer !== leaf.subject ||
      !leaf.verify(leaf.publicKey) ||
      Date.now() < Date.parse(cert.valid_from) ||
      Date.now() > Date.parse(cert.valid_to)
    )
      throw Error()
    const names = [
      hostname,
      cert.subject.CN,
      ...(cert.subjectaltname || '')
        .split(', ')
        .filter((v) => v.startsWith('DNS:'))
        .map((v) => v.slice(4)),
    ]
    const name = names.find(
      (v) => typeof v === 'string' && /^[a-z0-9.-]+$/i.test(v) && !checkServerIdentity(v, cert),
    )
    if (!name) throw Error()
    return { name, fingerprint: leaf.fingerprint256, pem: leaf.toString() }
  } finally {
    socket.destroy()
  }
}

// Use a per-connection CA file for FFmpeg. Never change the system trust store.
export function certificateOptions(cert) {
  const options = ['option tls_verify 1', 'option verifyhost ' + cert.name]
  if (!cert.pem) return { options, dispose: () => {} }
  const dir = mkdtempSync(join(tmpdir(), 'replens-'))
  const dispose = () => rmSync(dir, { recursive: true, force: true })
  const file = join(dir, 'certificate.pem')
  try {
    if (/[\r\n'\\]/.test(file)) throw Error()
    writeFileSync(file, cert.pem, { mode: 0o600 })
    options.push("option ca_file '" + file + "'")
    return { options, dispose }
  } catch (e) {
    dispose()
    throw e
  }
}
