import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { loadConfig } from '../server/config.js';
import { openDatabase } from '../server/db.js';
import { createVault } from '../server/vault.js';
import { buildApp } from '../server/app.js';
import { hashPassword, verifyPassword, prepareSetupCode, resetPassword } from '../server/auth.js';

const DAY = 24 * 60 * 60 * 1000;
const PASSWORD = 'richtig-lang';
const ORIGIN = 'http://localhost';

async function setup(t, env = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'replens-auth-'));
  const db = openDatabase(join(dir, 'replens.db'));
  const config = { ...loadConfig(env), dataDir: dir };
  const clock = { now: 1_800_000_000_000 };
  const app = await buildApp({
    config,
    db,
    vault: createVault(randomBytes(32)),
    clock: () => clock.now,
    log: false,
    webRoot: join(dir, 'missing-web'),
  });
  app.get('/api/test-private', { preHandler: app.requireSession }, async () => ({ ok: true }));
  t.after(async () => {
    await app.close();
    db.close();
    await rm(dir, { recursive: true, force: true });
  });
  const logged = [];
  const code = prepareSetupCode(db, config, { info: (msg) => logged.push(msg) });
  return { app, db, config, clock, code, logged };
}

function post(app, url, body, cookie) {
  return app.inject({
    method: 'POST',
    url,
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    cookies: cookie ? { replens_session: cookie } : undefined,
    payload: JSON.stringify(body ?? {}),
  });
}

function get(app, url, cookie) {
  return app.inject({ method: 'GET', url, cookies: cookie ? { replens_session: cookie } : undefined });
}

function sessionCookie(res) {
  return res.cookies.find((c) => c.name === 'replens_session')?.value;
}

async function setUp(env) {
  const res = await post(env.app, '/api/setup', { code: env.code, password: PASSWORD });
  assert.equal(res.statusCode, 200);
  return sessionCookie(res);
}

test('hashPassword uses scrypt format and verifies', async () => {
  const stored = await hashPassword('geheimes-passwort');
  const parts = stored.split('$');
  assert.equal(parts.length, 6);
  assert.deepEqual(parts.slice(0, 4), ['scrypt', '16384', '8', '1']);
  assert.equal(Buffer.from(parts[5], 'base64').length, 64);
  assert.notEqual(await hashPassword('geheimes-passwort'), stored);
  assert.equal(await verifyPassword('geheimes-passwort', stored), true);
  assert.equal(await verifyPassword('falsches-passwort', stored), false);
  assert.equal(await verifyPassword('geheimes-passwort', 'kaputt'), false);
});

test('prepareSetupCode logs exactly one line with the generated code', async (t) => {
  const { code, logged } = await setup(t);
  assert.match(code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.deepEqual(logged, [`Setup code: ${code} (valid until the account is created)`]);
});

test('setup requires the setup code and creates a session', async (t) => {
  const env = await setup(t);
  const { app, code } = env;
  assert.deepEqual((await get(app, '/api/session')).json(), { setup: true, authenticated: false });

  const wrong = await post(app, '/api/setup', { code: 'AAAA-BBBB', password: PASSWORD });
  assert.equal(wrong.statusCode, 403);
  assert.deepEqual(wrong.json(), { error: 'invalid-code' });

  const weak = await post(app, '/api/setup', { code, password: 'kurz' });
  assert.equal(weak.statusCode, 400);
  assert.deepEqual(weak.json(), { error: 'weak-password' });

  const ok = await post(app, '/api/setup', { code, password: '0123456789' });
  assert.equal(ok.statusCode, 200);
  const header = [ok.headers['set-cookie']].flat().join('\n');
  assert.match(header, /replens_session=/);
  assert.match(header, /HttpOnly/);
  assert.match(header, /SameSite=Strict/);
  assert.match(header, /Path=\//);
  assert.deepEqual((await get(app, '/api/session', sessionCookie(ok))).json(), { setup: false, authenticated: true });

  const again = await post(app, '/api/setup', { code, password: '0123456789' });
  assert.equal(again.statusCode, 409);
});

test('env setup code works and nothing secret is stored in clear', async (t) => {
  const env = await setup(t, { REPLENS_SETUP_CODE: 'ABCD-2345' });
  const { app, db, code, logged } = env;
  assert.equal(code, null);
  assert.deepEqual(logged, []);
  const rows = db.prepare('SELECT * FROM setup_code').all();
  assert.equal(rows.length, 1);

  const res = await post(app, '/api/setup', { code: 'ABCD-2345', password: PASSWORD });
  assert.equal(res.statusCode, 200);
  const token = sessionCookie(res);
  assert.ok(token.length >= 43);

  const values = [...rows, ...['account', 'sessions', 'setup_code'].flatMap((table) => db.prepare(`SELECT * FROM ${table}`).all())]
    .flatMap((row) => Object.values(row))
    .map(String);
  assert.ok(values.length > 0);
  for (const value of values) {
    assert.ok(!value.includes(PASSWORD), 'password stored in clear');
    assert.ok(!value.includes('ABCD-2345'), 'setup code stored in clear');
    assert.ok(!value.includes(token), 'session token stored in clear');
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM setup_code').get().n, 0);
});

test('login rate limit', async (t) => {
  const env = await setup(t);
  const { app, clock } = env;
  await setUp(env);
  for (let i = 0; i < 5; i++) {
    const res = await post(app, '/api/login', { password: 'falsch-falsch' });
    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.json(), { error: 'wrong-password' });
  }
  const blocked = await post(app, '/api/login', { password: PASSWORD });
  assert.equal(blocked.statusCode, 429);
  assert.deepEqual(blocked.json(), { error: 'too-many-attempts' });

  clock.now += 60_000;
  const ok = await post(app, '/api/login', { password: PASSWORD });
  assert.equal(ok.statusCode, 200);
  assert.ok(sessionCookie(ok));
});

function statusCounts(responses) {
  const counts = {};
  for (const res of responses) counts[res.statusCode] = (counts[res.statusCode] ?? 0) + 1;
  return counts;
}

test('parallel wrong logins cannot pass the limit', async (t) => {
  const env = await setup(t);
  await setUp(env);
  const responses = await Promise.all(
    Array.from({ length: 20 }, () => post(env.app, '/api/login', { password: 'falsch-falsch' })),
  );
  assert.deepEqual(statusCounts(responses), { 401: 5, 429: 15 });
  assert.equal((await post(env.app, '/api/login', { password: PASSWORD })).statusCode, 429);
});

test('parallel wrong setup codes cannot pass the limit', async (t) => {
  const env = await setup(t);
  const responses = await Promise.all(
    Array.from({ length: 20 }, () => post(env.app, '/api/setup', { code: 'AAAA-BBBB', password: PASSWORD })),
  );
  assert.deepEqual(statusCounts(responses), { 403: 5, 429: 15 });
  assert.equal((await post(env.app, '/api/setup', { code: env.code, password: PASSWORD })).statusCode, 429);
});

test('parallel wrong current passwords cannot pass the limit', async (t) => {
  const env = await setup(t);
  const cookie = await setUp(env);
  const responses = await Promise.all(
    Array.from({ length: 20 }, () =>
      post(env.app, '/api/password', { current: 'falsch-falsch', next: 'ganz-neues-passwort' }, cookie),
    ),
  );
  assert.deepEqual(statusCounts(responses), { 403: 5, 429: 15 });
});

test('successful attempts do not count toward the limit', async (t) => {
  const env = await setup(t);
  await setUp(env);
  for (let i = 0; i < 6; i++) {
    assert.equal((await post(env.app, '/api/login', { password: PASSWORD })).statusCode, 200);
  }
});

test('trusted proxy: client-chosen X-Forwarded-For does not escape the limit', async (t) => {
  const env = await setup(t, { REPLENS_TRUST_PROXY: 'true' });
  await setUp(env);
  const login = (forwardedFor) =>
    env.app.inject({
      method: 'POST',
      url: '/api/login',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': forwardedFor },
      payload: JSON.stringify({ password: 'falsch-falsch' }),
    });
  for (let i = 0; i < 5; i++) {
    assert.equal((await login(`198.51.100.${i}, 10.0.0.1`)).statusCode, 401);
  }
  assert.equal((await login('198.51.100.99, 10.0.0.1')).statusCode, 429);
  assert.equal((await login('198.51.100.1, 10.0.0.2')).statusCode, 401, 'another client behind the proxy has its own limit');
});

test('trusted proxy: only a loopback or private peer counts as the proxy', async (t) => {
  const env = await setup(t, { REPLENS_TRUST_PROXY: 'true' });
  await setUp(env);
  const login = (remoteAddress, forwardedFor) =>
    env.app.inject({
      method: 'POST',
      url: '/api/login',
      remoteAddress,
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': forwardedFor },
      payload: JSON.stringify({ password: 'falsch-falsch' }),
    });
  // A client that reaches the port directly cannot pick a new address per request.
  for (let i = 0; i < 5; i++) {
    assert.equal((await login('203.0.113.7', `198.51.100.${i}`)).statusCode, 401);
  }
  assert.equal((await login('203.0.113.7', '198.51.100.99')).statusCode, 429);
  assert.equal((await login('::ffff:203.0.113.8', '198.51.100.1')).statusCode, 401);

  // Behind a proxy in a private network, every client keeps its own limit.
  const peers = ['172.18.0.3', '10.1.2.3', '192.168.5.5', '::ffff:172.18.0.3', 'fd00::5', 'fe80::1', '::1', '127.0.0.5'];
  for (const [j, peer] of peers.entries()) {
    for (let i = 0; i < 6; i++) assert.equal((await login(peer, `192.0.2.${j * 10 + i}`)).statusCode, 401, peer);
  }
});

test('sessions expire after 30 days unless used', async (t) => {
  const env = await setup(t);
  const { app, clock } = env;
  const cookie = await setUp(env);

  clock.now += 29 * DAY;
  assert.equal((await get(app, '/api/test-private', cookie)).statusCode, 200);
  clock.now += 29 * DAY;
  const used = await get(app, '/api/test-private', cookie);
  assert.equal(used.statusCode, 200, 'use extends the session');
  assert.match([used.headers['set-cookie']].flat().join('\n'), /replens_session=/, 'cookie refreshed');

  clock.now += 31 * DAY;
  const expired = await get(app, '/api/test-private', cookie);
  assert.equal(expired.statusCode, 401);
  assert.deepEqual(expired.json(), { error: 'unauthenticated' });
  assert.deepEqual((await get(app, '/api/session', cookie)).json(), { setup: false, authenticated: false });
});

test('password change ends other sessions', async (t) => {
  const env = await setup(t);
  const { app } = env;
  await setUp(env);
  const a = sessionCookie(await post(app, '/api/login', { password: PASSWORD }));
  const b = sessionCookie(await post(app, '/api/login', { password: PASSWORD }));
  assert.ok(a && b && a !== b);

  const unauthenticated = await post(app, '/api/password', { current: PASSWORD, next: 'ganz-neues-passwort' });
  assert.equal(unauthenticated.statusCode, 401);

  const wrong = await post(app, '/api/password', { current: 'falsch-falsch', next: 'ganz-neues-passwort' }, a);
  assert.deepEqual(wrong.json(), { error: 'wrong-password' });
  const weak = await post(app, '/api/password', { current: PASSWORD, next: 'kurz' }, a);
  assert.equal(weak.statusCode, 400);
  assert.deepEqual(weak.json(), { error: 'weak-password' });

  const changed = await post(app, '/api/password', { current: PASSWORD, next: 'ganz-neues-passwort' }, a);
  assert.equal(changed.statusCode, 200);
  assert.equal((await get(app, '/api/test-private', a)).statusCode, 200);
  assert.equal((await get(app, '/api/test-private', b)).statusCode, 401);

  assert.equal((await post(app, '/api/login', { password: PASSWORD })).statusCode, 401);
  assert.equal((await post(app, '/api/login', { password: 'ganz-neues-passwort' })).statusCode, 200);
});

test('logout ends the session', async (t) => {
  const env = await setup(t);
  const { app } = env;
  const cookie = await setUp(env);
  const res = await post(app, '/api/logout', {}, cookie);
  assert.equal(res.statusCode, 200);
  assert.match([res.headers['set-cookie']].flat().join('\n'), /replens_session=;/);
  assert.equal((await get(app, '/api/test-private', cookie)).statusCode, 401);
});

test('cli reset-password', async (t) => {
  const env = await setup(t);
  const { app, db } = env;
  const cookie = await setUp(env);
  const code = resetPassword(db);
  assert.match(code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.deepEqual((await get(app, '/api/session', cookie)).json(), { setup: true, authenticated: false });
  assert.equal((await get(app, '/api/test-private', cookie)).statusCode, 401);
  assert.equal((await post(app, '/api/login', { password: PASSWORD })).statusCode, 409);
  const res = await post(app, '/api/setup', { code, password: 'nach-dem-reset' });
  assert.equal(res.statusCode, 200);
});
