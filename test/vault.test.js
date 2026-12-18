import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, stat, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createVault, loadSecretKey, VaultError } from '../server/vault.js';

test('seal and open round trip', () => {
  const v = createVault(randomBytes(32));
  const s = v.seal('ogt_abc');
  assert.equal(v.open(s), 'ogt_abc');
  assert.match(s, /^v1\.[\w-]+\.[\w-]+$/);
  assert.ok(!s.includes('ogt_abc'));
  assert.notEqual(v.seal('ogt_abc'), s);
});

test('wrong key or bad format throws VaultError', () => {
  const v = createVault(randomBytes(32));
  const other = createVault(randomBytes(32));
  const s = v.seal('x');
  assert.throws(() => other.open(s), VaultError);
  assert.throws(() => v.open('garbage'), VaultError);
  assert.throws(() => v.open('v2.a.b'), VaultError);
  assert.throws(() => v.open('v1.AAAA.AA'), VaultError);
  assert.throws(() => v.open(null), VaultError);
});

test('createVault rejects wrong key length', () => {
  assert.throws(() => createVault(Buffer.alloc(16)), VaultError);
});

test('loadSecretKey creates a 0600 file and reuses it', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'replens-key-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const a = loadSecretKey({ env: null, dataDir: dir });
  assert.equal(a.length, 32);
  assert.equal((await stat(join(dir, 'secret.key'))).mode & 0o777, 0o600);
  const b = loadSecretKey({ env: null, dataDir: dir });
  assert.ok(a.equals(b));
  assert.ok(!(await readFile(join(dir, 'secret.key'), 'utf8')).includes('\n\n'));
});

test('loadSecretKey uses env key and validates length', async (t) => {
  const key = randomBytes(32);
  const k = loadSecretKey({ env: key.toString('base64'), dataDir: '/nonexistent' });
  assert.ok(k.equals(key));
  assert.throws(() => loadSecretKey({ env: randomBytes(16).toString('base64'), dataDir: '/x' }), /REPLENS_SECRET_KEY/);
  assert.throws(() => loadSecretKey({ env: '!!!', dataDir: '/x' }), /REPLENS_SECRET_KEY/);
});
