import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, chmodSync } from 'node:fs';
import { join } from 'node:path';

export class VaultError extends Error {
  constructor(message) {
    super(message);
    this.name = 'VaultError';
  }
}

const KEY_BYTES = 32;

function decodeKey(text, source) {
  const trimmed = text.trim();
  const key = /^[A-Za-z0-9+/_-]+={0,2}$/.test(trimmed) ? Buffer.from(trimmed, 'base64') : Buffer.alloc(0);
  if (key.length !== KEY_BYTES) {
    throw new Error(`${source} muss ${KEY_BYTES} Byte als Base64 enthalten.`);
  }
  return key;
}

export function loadSecretKey({ env, dataDir }) {
  if (env) return decodeKey(env, 'REPLENS_SECRET_KEY');
  const file = join(dataDir, 'secret.key');
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    const key = randomBytes(KEY_BYTES);
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(file, key.toString('base64'), { mode: 0o600, flag: 'wx' });
    chmodSync(file, 0o600);
    return key;
  }
  return decodeKey(text, `Die Schlüsseldatei ${file}`);
}

export function createVault(key) {
  if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) {
    throw new VaultError('Der Schlüssel muss 32 Byte lang sein.');
  }
  return {
    seal(plain) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, nonce);
      const body = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final(), cipher.getAuthTag()]);
      return `v1.${nonce.toString('base64url')}.${body.toString('base64url')}`;
    },
    open(sealed) {
      const parts = typeof sealed === 'string' ? sealed.split('.') : [];
      if (parts.length !== 3 || parts[0] !== 'v1') throw new VaultError('Unbekanntes Format.');
      const nonce = Buffer.from(parts[1], 'base64url');
      const body = Buffer.from(parts[2], 'base64url');
      if (nonce.length !== 12 || body.length < 16) throw new VaultError('Unbekanntes Format.');
      try {
        const decipher = createDecipheriv('aes-256-gcm', key, nonce);
        decipher.setAuthTag(body.subarray(body.length - 16));
        return Buffer.concat([decipher.update(body.subarray(0, body.length - 16)), decipher.final()]).toString('utf8');
      } catch {
        throw new VaultError('Entschlüsselung fehlgeschlagen.');
      }
    },
  };
}
