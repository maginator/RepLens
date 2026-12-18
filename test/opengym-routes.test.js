import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import { loadConfig } from '../server/config.js';
import { openDatabase } from '../server/db.js';
import { createVault } from '../server/vault.js';
import { buildApp } from '../server/app.js';
import { prepareSetupCode } from '../server/auth.js';

const ORIGIN = 'http://localhost';
const TOKEN = 'ogt_' + 'a'.repeat(43);
const BASE = 'https://gym.example.com/';

function openGymMock(calls) {
  return async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith('/api/token/me')) {
      if (init.headers.Authorization !== 'Bearer ' + TOKEN) return new Response(null, { status: 401 });
      return Response.json({ token: { scopes: { workouts: 'apply' } } });
    }
    return Response.json({ state: { unit: 'kg', routines: [{ id: 'a', name: 'Montag', ex: [{ id: '0292', sets: 3, reps: 10 }] }] } });
  };
}

async function setup(t, { env = {}, key = randomBytes(32), request, log = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'replens-og-'));
  const db = openDatabase(join(dir, 'replens.db'));
  const calls = [];
  const config = { ...loadConfig(env), dataDir: dir };
  const app = await buildApp({
    config,
    db,
    vault: createVault(key),
    log,
    webRoot: join(dir, 'missing-web'),
    deps: { request: request ?? openGymMock(calls), resolve: async () => ({ address: '172.18.0.4', family: 4 }) },
  });
  t.after(() => app.close());
  t.after(async () => {
    db.close();
    await rm(dir, { recursive: true, force: true });
  });
  const code = prepareSetupCode(db, config, { info: () => {} });
  const res = await call(app, 'POST', '/api/setup', { code, password: 'richtig-lang' });
  const cookie = res.cookies.find((c) => c.name === 'replens_session').value;
  return { app, db, dir, calls, cookie, key };
}

function call(app, method, url, body, cookie) {
  return app.inject({
    method,
    url,
    headers: method === 'GET' ? {} : { 'content-type': 'application/json', origin: ORIGIN },
    cookies: cookie ? { replens_session: cookie } : undefined,
    payload: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
}

test('stored access: token sealed in the database, never in a response', async (t) => {
  const { app, db, calls, cookie } = await setup(t);
  assert.equal((await call(app, 'GET', '/api/opengym')).statusCode, 401);
  assert.deepEqual((await call(app, 'GET', '/api/opengym', null, cookie)).json(), { configured: false });
  const put = await call(app, 'PUT', '/api/opengym', { base: BASE, token: TOKEN }, cookie);
  assert.equal(put.statusCode, 200);
  assert.equal(calls[0].url, 'https://gym.example.com/api/token/me');
  const row = db.prepare('SELECT * FROM opengym').get();
  assert.ok(!JSON.stringify(row).includes(TOKEN));
  assert.equal(row.base, BASE);
  const get = await call(app, 'GET', '/api/opengym', null, cookie);
  assert.deepEqual(get.json(), { configured: true, base: BASE, scope: row.scope, version: put.json().version, insecure: false });
  assert.ok(!put.body.includes(TOKEN) && !get.body.includes(TOKEN));
  assert.match(row.scope, /^\d+(-\d+){11}$/);

  const test_ = await call(app, 'POST', '/api/opengym/test', {}, cookie);
  assert.deepEqual(test_.json(), { ok: true, scopes: { workouts: 'apply' } });

  calls.length = 0;
  const plans = await call(app, 'GET', '/api/opengym/plans', null, cookie);
  assert.equal(plans.statusCode, 200);
  assert.equal(plans.json().scope, row.scope);
  assert.equal(plans.json().routines[0].name, 'Montag');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer ' + TOKEN);
  assert.ok(!plans.body.includes(TOKEN));

  assert.equal((await call(app, 'DELETE', '/api/opengym', {}, cookie)).statusCode, 200);
  assert.equal(db.prepare('SELECT * FROM opengym').get(), undefined);
});

test('invalid input is rejected without storing; openGym status is passed on', async (t) => {
  const { app, db, calls, cookie } = await setup(t);
  for (const body of [
    { base: BASE, token: 'bad' },
    { base: 'http://gym.example.com', token: TOKEN },
    { base: 'https://u:p@gym.example.com', token: TOKEN },
    { base: BASE },
    {},
  ]) {
    const res = await call(app, 'PUT', '/api/opengym', body, cookie);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.json(), { error: 'invalid' });
  }
  assert.equal(calls.length, 0);
  const wrong = await call(app, 'PUT', '/api/opengym', { base: BASE, token: 'ogt_' + 'b'.repeat(43) }, cookie);
  assert.equal(wrong.statusCode, 401);
  assert.ok(!wrong.body.includes('ogt_'));
  assert.equal(db.prepare('SELECT * FROM opengym').get(), undefined);
});

test('no access stored: 409 not-configured', async (t) => {
  const { app, cookie } = await setup(t);
  for (const [method, url] of [
    ['GET', '/api/opengym/plans'],
    ['POST', '/api/opengym/test'],
    ['POST', '/api/opengym/workout'],
  ]) {
    const res = await call(app, method, url, {}, cookie);
    assert.equal(res.statusCode, 409);
    assert.deepEqual(res.json(), { error: 'not-configured' });
  }
});

test('http base is flagged insecure and needs the switch', async (t) => {
  const denied = await setup(t);
  const no = await call(denied.app, 'PUT', '/api/opengym', { base: 'http://192.168.1.5:8080', token: TOKEN }, denied.cookie);
  assert.equal(no.statusCode, 400);
  const { app, cookie } = await setup(t, { env: { REPLENS_OPENGYM_ALLOW_HTTP: 'true' } });
  const put = await call(app, 'PUT', '/api/opengym', { base: 'http://opengym:8080', token: TOKEN }, cookie);
  assert.equal(put.statusCode, 200);
  assert.equal(put.json().insecure, true);
  assert.equal((await call(app, 'GET', '/api/opengym', null, cookie)).json().insecure, true);
});

test('a different vault key yields 409 secret-unreadable and the app keeps running', async (t) => {
  const first = await setup(t);
  await call(first.app, 'PUT', '/api/opengym', { base: BASE, token: TOKEN }, first.cookie);
  const config = { ...loadConfig({}), dataDir: first.dir };
  const calls = [];
  const app = await buildApp({
    config,
    db: first.db,
    vault: createVault(randomBytes(32)),
    log: false,
    webRoot: join(first.dir, 'missing-web'),
    deps: { request: openGymMock(calls) },
  });
  t.after(() => app.close());
  const res = await call(app, 'GET', '/api/opengym/plans', null, first.cookie);
  assert.equal(res.statusCode, 409);
  assert.deepEqual(res.json(), { error: 'secret-unreadable' });
  assert.equal(calls.length, 0);
  assert.equal((await call(app, 'GET', '/api/health')).statusCode, 200);
  assert.equal((await call(app, 'GET', '/api/opengym', null, first.cookie)).json().configured, true);
});

test('a failed connection to openGym is logged by its code, without address or token', async (t) => {
  const lines = [];
  const stream = new Writable({
    write(chunk, _enc, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  const refused = async () => {
    throw new TypeError('fetch failed', { cause: Object.assign(new Error('connect ECONNREFUSED 10.0.0.9:443'), { code: 'ECONNREFUSED' }) });
  };
  const { app, cookie } = await setup(t, { request: refused, log: { level: 'info', stream } });
  const put = await call(app, 'PUT', '/api/opengym', { base: BASE, token: TOKEN }, cookie);
  assert.equal(put.statusCode, 502);
  const log = lines.join('');
  const warning = lines.map((line) => JSON.parse(line)).find((entry) => entry.level === 40);
  assert.ok(warning, 'a warn line');
  assert.match(JSON.stringify(warning), /ECONNREFUSED/);
  assert.ok(!log.includes('gym.example.com'), 'no address in the log');
  assert.ok(!log.includes(TOKEN), 'no token in the log');
});

test('workout is bound to the reviewed destination even after token replacement', async (t) => {
  const { app, cookie, calls } = await setup(t);
  const save = async () => (await call(app, 'PUT', '/api/opengym', { base: BASE, token: TOKEN }, cookie)).json();
  const a = await save();
  const b = await save();
  assert.ok(a.version && a.version !== b.version);
  assert.equal((await call(app, 'GET', '/api/opengym/plans', null, cookie)).json().destination.version, b.version);
  calls.length = 0;
  for (const version of [undefined, a.version]) {
    const res = await call(app, 'POST', '/api/opengym/workout', { version }, cookie);
    assert.equal(res.statusCode, 409);
    assert.equal(res.json().error, 'destination-changed');
  }
  assert.equal(calls.length, 0);
});

test('drafts require login, survive reads, protect newer edits and support explicit discard', async (t) => {
  const { app, cookie, db } = await setup(t);
  const id = 'replens-' + crypto.randomUUID(),
    path = '/api/drafts/' + id;
  const draft = {
    sets: [{ id: 'curl', planTitle: 'Montag', count: 5, weight: 7, reps: [], unit: 'kg', duration: 3, detected: 5 }],
    selection: { exercise: 'curl' },
  };
  const update = (revision, mutation = crypto.randomUUID()) =>
    call(app, 'PUT', path, { revision, mutation, draft }, cookie);
  assert.equal((await call(app, 'GET', '/api/drafts')).statusCode, 401);
  const mutation = crypto.randomUUID();
  assert.equal((await update(0, mutation)).statusCode, 200);
  assert.equal((await update(0, mutation)).json().revision, 1);
  assert.equal((await update(0)).statusCode, 409);
  assert.equal((await update(1)).json().revision, 2);
  assert.equal((await call(app, 'GET', '/api/drafts', null, cookie)).json()[0].id, id);
  assert.equal((await call(app, 'GET', path, null, cookie)).json().draft.sets[0].weight, 7);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM drafts').all()).includes('Montag'));
  assert.equal((await call(app, 'DELETE', path, { revision: 1 }, cookie)).statusCode, 409);
  assert.equal((await call(app, 'DELETE', path, { revision: 2 }, cookie)).statusCode, 200);
  assert.equal((await update(2)).statusCode, 409);
  assert.deepEqual((await call(app, 'GET', '/api/drafts', null, cookie)).json(), []);
});

test('discard prevents sending a stale draft and concurrent edits prevent an upload', async (t) => {
  const { app, cookie, calls } = await setup(t);
  const { version } = (await call(app, 'PUT', '/api/opengym', { base: BASE, token: TOKEN }, cookie)).json();
  const id = 'replens-' + crypto.randomUUID(),
    path = '/api/drafts/' + id;
  const draft = {
    sets: [{ id: 'curl', planTitle: 'Montag', count: 5, weight: 7, reps: [], unit: 'kg', duration: 3, detected: 5 }],
    selection: { exercise: 'curl' },
  };
  await call(app, 'PUT', path, { draft, revision: 0, mutation: crypto.randomUUID() }, cookie);
  calls.length = 0;
  const send = (revision) => call(app, 'POST', '/api/opengym/workout', { version, revision, session: { id } }, cookie);
  assert.equal((await send(0)).json().error, 'draft-changed');
  await call(app, 'DELETE', path, { revision: 1 }, cookie);
  assert.equal((await send(1)).json().error, 'draft-changed');
  assert.equal(calls.length, 0);
});

test('after a lost confirmation an identical retry is safe, a changed retry is rejected', async (t) => {
  let writes = 0;
  const { app, cookie } = await setup(t, {
    request: async (url, init) => {
      if (String(url).endsWith('/me')) return Response.json({ token: { scopes: { workouts: 'apply' } } });
      if (init.method === 'PUT') {
        writes++;
        return Response.json({ ok: true });
      }
      return Response.json({ state: { workouts: [], unit: 'kg' }, rev: 2, wid: 'demo' });
    },
  });
  const { version } = (await call(app, 'PUT', '/api/opengym', { base: BASE, token: TOKEN }, cookie)).json();
  const id = 'replens-' + crypto.randomUUID();
  const draft = {
    sets: [{ id: 'curl', planTitle: 'Montag', count: 5, weight: 7, reps: [], unit: 'kg', duration: 3, detected: 5 }],
    selection: { exercise: 'curl' },
  };
  await call(app, 'PUT', '/api/drafts/' + id, { draft, revision: 0, mutation: crypto.randomUUID() }, cookie);
  const session = {
    id,
    name: 'Montag',
    unit: 'kg',
    rows: [{ id: '0416', group: 'a', weight: 7, count: 5, start: 100, end: 3100 }],
  };
  const send = () => call(app, 'POST', '/api/opengym/workout', { version, revision: 1, session }, cookie);
  assert.equal((await send()).json().ok, true);
  assert.equal((await send()).json().duplicate, true);
  session.rows[0].count = 6;
  assert.equal((await send()).statusCode, 409);
  assert.equal(writes, 1);
});
