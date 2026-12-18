export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

const TLS_MODES = ['off', 'self-signed', 'file'];

function bool(value) {
  return value === 'true' || value === '1';
}

function optional(value) {
  return value === undefined || value === '' ? null : value;
}

function parsePort(value) {
  if (value === undefined || value === '') return 4318;
  const port = /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError(`REPLENS_PORT muss eine Zahl von 1 bis 65535 sein (war: ${value}).`);
  }
  return port;
}

function parseTls(env) {
  const mode = optional(env.REPLENS_TLS) ?? 'off';
  if (!TLS_MODES.includes(mode)) {
    throw new ConfigError(`REPLENS_TLS muss off, self-signed oder file sein (war: ${mode}).`);
  }
  const hosts = (env.REPLENS_TLS_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean);
  const tls = { mode, hosts };
  if (mode === 'file') {
    const cert = optional(env.REPLENS_TLS_CERT);
    const key = optional(env.REPLENS_TLS_KEY);
    if (!cert) throw new ConfigError('REPLENS_TLS_CERT fehlt (nötig bei REPLENS_TLS=file).');
    if (!key) throw new ConfigError('REPLENS_TLS_KEY fehlt (nötig bei REPLENS_TLS=file).');
    tls.cert = cert;
    tls.key = key;
  }
  return tls;
}

function parsePublicUrl(value) {
  if (value === undefined || value === '') return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError(`REPLENS_PUBLIC_URL ist keine gültige Adresse (war: ${value}).`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ConfigError('REPLENS_PUBLIC_URL muss mit http:// oder https:// beginnen.');
  }
  return url;
}

// The placeholder an older docker-compose.yml showed as an example value.
const SETUP_CODE_PLACEHOLDER = 'ÄNDERE-MICH';

function parseSetupCode(value) {
  const code = optional(value);
  if (code === null) return null;
  const normalized = code.trim().toUpperCase();
  if (normalized.length < 8 || normalized === SETUP_CODE_PLACEHOLDER) {
    throw new ConfigError('REPLENS_SETUP_CODE muss ein eigener Code mit mindestens 8 Zeichen sein.');
  }
  return code;
}

export function loadConfig(env = process.env) {
  return {
    port: parsePort(env.REPLENS_PORT),
    host: optional(env.REPLENS_HOST) ?? '0.0.0.0',
    dataDir: optional(env.REPLENS_DATA) ?? './data',
    tls: parseTls(env),
    trustProxy: bool(env.REPLENS_TRUST_PROXY),
    publicUrl: parsePublicUrl(env.REPLENS_PUBLIC_URL),
    setupCode: parseSetupCode(env.REPLENS_SETUP_CODE),
    secretKey: optional(env.REPLENS_SECRET_KEY),
    opengymAllowHttp: bool(env.REPLENS_OPENGYM_ALLOW_HTTP),
  };
}
