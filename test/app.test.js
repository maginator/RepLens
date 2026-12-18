import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { randomBytes } from 'node:crypto';
import { loadConfig } from '../server/config.js';
import { openDatabase } from '../server/db.js';
import { createVault } from '../server/vault.js';
import { buildApp } from '../server/app.js';

const CSP =
  "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'";

async function setup(t, { env = {}, web = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'replens-app-'));
  const webRoot = join(dir, 'web');
  if (web) {
    await mkdir(join(webRoot, 'vendor'), { recursive: true });
    await writeFile(join(webRoot, 'index.html'), '<!doctype html><title>RepLens</title>');
    await writeFile(join(webRoot, 'vendor', 'vision.wasm'), Buffer.from([0, 97, 115, 109]));
  }
  const db = openDatabase(join(dir, 'replens.db'));
  const lines = [];
  const stream = new Writable({
    write(chunk, _enc, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  const app = await buildApp({
    config: { ...loadConfig(env), dataDir: dir },
    db,
    vault: createVault(randomBytes(32)),
    log: { level: 'info', stream },
    webRoot,
  });
  app.get('/api/opengym', { preHandler: app.requireSession }, async () => ({ ok: true }));
  t.after(async () => {
    await app.close();
    db.close();
    await rm(dir, { recursive: true, force: true });
  });
  return { app, log: () => lines.join('') };
}

function logout(app, headers) {
  return app.inject({ method: 'POST', url: '/api/logout', headers, payload: '{}' });
}

test('health check needs no session', async (t) => {
  const { app } = await setup(t);
  const res = await app.inject({ method: 'GET', url: '/api/health' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { ok: true });
});

test('state-changing requests need matching origin and json', async (t) => {
  const { app } = await setup(t);
  const evil = await logout(app, { 'content-type': 'application/json', origin: 'https://evil.example' });
  assert.equal(evil.statusCode, 403);
  assert.deepEqual(evil.json(), { error: 'origin' });

  const missing = await logout(app, { 'content-type': 'application/json' });
  assert.equal(missing.statusCode, 403);
  assert.deepEqual(missing.json(), { error: 'origin' });

  const plain = await logout(app, { 'content-type': 'text/plain', origin: 'http://localhost' });
  assert.equal(plain.statusCode, 415);
  const none = await app.inject({ method: 'POST', url: '/api/logout', headers: { origin: 'http://localhost' } });
  assert.equal(none.statusCode, 415);

  const ok = await logout(app, { 'content-type': 'application/json; charset=utf-8', origin: 'http://localhost' });
  assert.equal(ok.statusCode, 200);
  assert.doesNotMatch(String(ok.headers['set-cookie']), /Secure/, 'plain http sets no Secure');

  const broken = await app.inject({
    method: 'POST',
    url: '/api/login',
    headers: { 'content-type': 'application/json', origin: 'http://localhost' },
    payload: '{nope',
  });
  assert.equal(broken.statusCode, 400);
  assert.equal(typeof broken.json().error, 'string');

  const privateRoute = await app.inject({ method: 'GET', url: '/api/opengym' });
  assert.equal(privateRoute.statusCode, 401);
  assert.deepEqual(privateRoute.json(), { error: 'unauthenticated' });
});

test('proxy without trust gives a clear warning', async (t) => {
  const headers = {
    host: 'replens.lan',
    'x-forwarded-proto': 'https',
    origin: 'https://replens.lan',
    'content-type': 'application/json',
  };
  const untrusted = await setup(t);
  assert.equal((await logout(untrusted.app, headers)).statusCode, 403);
  assert.equal((await logout(untrusted.app, headers)).statusCode, 403);
  assert.equal(untrusted.log().split('REPLENS_TRUST_PROXY').length - 1, 1);
  assert.match(untrusted.log(), /"level":40/);

  const trusted = await setup(t, { env: { REPLENS_TRUST_PROXY: 'true' } });
  const behindProxy = await logout(trusted.app, headers);
  assert.equal(behindProxy.statusCode, 200);
  assert.match(String(behindProxy.headers['set-cookie']), /Secure/, 'https behind trusted proxy sets Secure');
  assert.ok(!trusted.log().includes('REPLENS_TRUST_PROXY'));

  const pinned = await setup(t, { env: { REPLENS_PUBLIC_URL: 'https://replens.lan' } });
  assert.equal((await logout(pinned.app, headers)).statusCode, 200);
  assert.equal((await logout(pinned.app, { ...headers, origin: 'http://replens.lan' })).statusCode, 403);
});

test('static assets and headers', async (t) => {
  const { app } = await setup(t, { web: true });
  const home = await app.inject({ method: 'GET', url: '/' });
  assert.equal(home.statusCode, 200);
  assert.match(home.headers['content-type'], /^text\/html/);
  assert.equal(home.headers['content-security-policy'], CSP);
  assert.equal(home.headers['x-content-type-options'], 'nosniff');
  assert.equal(home.headers['referrer-policy'], 'no-referrer');
  assert.equal(home.headers['permissions-policy'], 'microphone=(), camera=(self), display-capture=()');

  const wasm = await app.inject({ method: 'GET', url: '/vendor/vision.wasm' });
  assert.equal(wasm.statusCode, 200);
  assert.equal(wasm.headers['content-type'], 'application/wasm');
  assert.equal(wasm.headers['content-security-policy'], CSP);

  const source = await app.inject({ method: 'GET', url: '/server/app.js' });
  assert.equal(source.statusCode, 404);

  const api = await app.inject({ method: 'GET', url: '/api/nothing' });
  assert.equal(api.statusCode, 404);
  assert.match(api.headers['content-type'], /^application\/json/);
  assert.deepEqual(api.json(), { error: 'not-found' });
  assert.equal(api.headers['content-security-policy'], CSP);

  const spa = await app.inject({ method: 'GET', url: '/einstellungen' });
  assert.equal(spa.statusCode, 200);
  assert.match(spa.headers['content-type'], /^text\/html/);
  assert.match(spa.body, /<title>RepLens<\/title>/);
  assert.equal(spa.headers['content-security-policy'], CSP);
});

test('api works without a web build', async (t) => {
  const { app } = await setup(t);
  assert.equal((await app.inject({ method: 'GET', url: '/' })).statusCode, 404);
  assert.equal((await app.inject({ method: 'GET', url: '/api/health' })).statusCode, 200);
});
