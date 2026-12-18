import { isIPv6 } from 'node:net'

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

function octets(host) {
  const m = IPV4.exec(host)
  if (!m) return null
  const parts = m.slice(1).map(Number)
  return parts.some((n) => n > 255) ? null : parts
}

// 10/8, 172.16/12, 192.168/16.
export function isPrivateIPv4(host) {
  const parts = octets(host)
  if (!parts) return false
  const [a, b] = parts
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

// The peer of a socket that may be the reverse proxy: loopback or a private network,
// IPv4 also in its IPv4-mapped IPv6 form (::ffff:a.b.c.d).
export function isLocalPeer(address) {
  if (typeof address !== 'string') return false
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address)
  const v4 = mapped ? mapped[1] : address
  const parts = octets(v4)
  if (parts) return parts[0] === 127 || isPrivateIPv4(v4)
  if (!isIPv6(address)) return false
  const lower = address.toLowerCase()
  if (lower === '::1') return true
  const first = parseInt(lower.split(':')[0] || '0', 16)
  // fc00::/7 (unique local) and fe80::/10 (link-local).
  return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80
}
