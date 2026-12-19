import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, stat, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ensureSelfSigned } from '../server/tls.js';

function fakeRun() {
  const calls = [];
  async function run(command, args) {
    calls.push({ command, args });
    await writeFile(args[args.indexOf('-keyout') + 1], 'KEY', { mode: 0o644 });
    await writeFile(args[args.indexOf('-out') + 1], 'CERT');
    return { stdout: '', stderr: '' };
  }
  return { run, calls };
}

test('creates a certificate for the given names and addresses, key readable only by the owner', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'replens-tls-'));
  try {
    const { run, calls } = fakeRun();
    const out = await ensureSelfSigned({ dir: join(dir, 'tls'), hosts: ['replens.lan', '10.0.0.2'], run });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].command, 'openssl');
    const { args } = calls[0];
    assert.equal(args[args.indexOf('-addext') + 1], 'subjectAltName=DNS:replens.lan,IP:10.0.0.2');
    assert.equal(args[args.indexOf('-days') + 1], '825');
    assert.equal(args[args.indexOf('-subj') + 1], '/CN=RepLens');
    assert.equal(args[args.indexOf('-pkeyopt') + 1], 'ec_paramgen_curve:prime256v1');
    assert.equal(out.cert, join(dir, 'tls', 'cert.pem'));
    assert.equal(out.key, join(dir, 'tls', 'key.pem'));
    assert.equal((await stat(out.key)).mode & 0o777, 0o600);
    assert.deepEqual((await readdir(join(dir, 'tls'))).sort(), ['cert.pem', 'key.pem']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('reuses existing files without calling openssl again', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'replens-tls-'));
  try {
    const { run, calls } = fakeRun();
    const first = await ensureSelfSigned({ dir, hosts: ['localhost'], run });
    const second = await ensureSelfSigned({ dir, hosts: ['localhost'], run });
    assert.equal(calls.length, 1);
    assert.deepEqual(second, first);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a failed openssl run leaves no half-written files and reports an English error', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'replens-tls-'));
  try {
    const run = async (_c, args) => {
      await writeFile(args[args.indexOf('-keyout') + 1], 'KEY');
      throw new Error('spawn openssl ENOENT');
    };
    await assert.rejects(ensureSelfSigned({ dir, hosts: ['localhost'], run }), /could not be created \(openssl\)/);
    assert.deepEqual(await readdir(dir), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
