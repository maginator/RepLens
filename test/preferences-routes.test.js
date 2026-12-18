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
import { prepareSetupCode } from '../server/auth.js';

const ORIGIN = 'http://localhost';

async function setup(t, { key = randomBytes(32) } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'replens-cam-'));
  const db = openDatabase(join(dir, 'replens.db'));
  const config = { ...loadConfig({}), dataDir: dir };
  const app = await buildApp({
    config,
    db,
    vault: createVault(key),
    log: false,
    webRoot: join(dir, 'missing-web'),
  });
  t.after(() => app.close());
  t.after(async () => {
    db.close();
    await rm(dir, { recursive: true, force: true });
  });
  const code = prepareSetupCode(db, config, { info: () => {} });
  const res = await call(app, 'POST', '/api/setup', { code, password: 'richtig-lang' });
  const cookie = res.cookies.find((c) => c.name === 'replens_session').value;
  return { app, db, cookie };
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


const P = 'replens.1.';
const put = (ctx, key, value) => call(ctx.app, 'PUT', `/api/preferences/${encodeURIComponent(key)}`, { value }, ctx.cookie);
const list = async (ctx) => (await call(ctx.app, 'GET', '/api/preferences', null, ctx.cookie)).json();

test('preference routes need a session', async (t) => {
  const ctx = await setup(t);
  assert.equal((await call(ctx.app, 'GET', '/api/preferences')).statusCode, 401);
  assert.equal((await call(ctx.app, 'PUT', `/api/preferences/${P}a`, { value: 1 })).statusCode, 401);
  assert.equal((await call(ctx.app, 'DELETE', `/api/preferences/${P}a`, {})).statusCode, 401);
  assert.equal((await call(ctx.app, 'POST', '/api/preferences/import', { entries: {} })).statusCode, 401);
});

test('stores, reads, overwrites and deletes values', async (t) => {
  const ctx = await setup(t);
  assert.deepEqual(await list(ctx), {});
  const res = await put(ctx, `${P}a`, { n: [1, 'x'] });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { ok: true });
  await put(ctx, `${P}b`, null);
  await put(ctx, `${P}c`, 'text');
  assert.deepEqual(await list(ctx), { [`${P}a`]: { n: [1, 'x'] }, [`${P}b`]: null, [`${P}c`]: 'text' });
  await put(ctx, `${P}a`, 2);
  assert.equal((await list(ctx))[`${P}a`], 2);
  const del = await call(ctx.app, 'DELETE', `/api/preferences/${P}a`, {}, ctx.cookie);
  assert.deepEqual([del.statusCode, del.json()], [200, { ok: true }]);
  assert.equal(`${P}a` in (await list(ctx)), false);
  const again = await call(ctx.app, 'DELETE', `/api/preferences/${P}a`, {}, ctx.cookie);
  assert.deepEqual([again.statusCode, again.json()], [200, { ok: true }]);
});

test('keys with slashes and colons survive URL encoding', async (t) => {
  const ctx = await setup(t);
  const key = `${P}mapping:a/b c`;
  assert.equal((await put(ctx, key, 7)).statusCode, 200);
  assert.deepEqual(await list(ctx), { [key]: 7 });
  assert.equal((await call(ctx.app, 'DELETE', `/api/preferences/${encodeURIComponent(key)}`, {}, ctx.cookie)).statusCode, 200);
  assert.deepEqual(await list(ctx), {});
});

test('rejects foreign prefixes, long keys and missing values with 400', async (t) => {
  const ctx = await setup(t);
  for (const key of ['other.key', 'satzwerk.1.a', `${P}${'k'.repeat(513 - P.length)}`]) {
    const res = await put(ctx, key, 1);
    assert.deepEqual([res.statusCode, res.json()], [400, { error: 'invalid' }], key.slice(0, 20));
  }
  assert.equal((await put(ctx, `${P}${'k'.repeat(512 - P.length)}`, 1)).statusCode, 200);
  const missing = await call(ctx.app, 'PUT', `/api/preferences/${P}a`, {}, ctx.cookie);
  assert.deepEqual([missing.statusCode, missing.json()], [400, { error: 'invalid' }]);
  const bad = await ctx.app.inject({
    method: 'PUT',
    url: `/api/preferences/${P}a`,
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    cookies: { replens_session: ctx.cookie },
    payload: '{nope',
  });
  assert.deepEqual([bad.statusCode, bad.json()], [400, { error: 'invalid' }]);
  const del = await call(ctx.app, 'DELETE', '/api/preferences/other.key', {}, ctx.cookie);
  assert.deepEqual([del.statusCode, del.json()], [400, { error: 'invalid' }]);
});

test('limits a value to 16 KiB of JSON', async (t) => {
  const ctx = await setup(t);
  const fits = 'x'.repeat(16384 - 2);
  assert.equal((await put(ctx, `${P}a`, fits)).statusCode, 200);
  const over = await put(ctx, `${P}b`, fits + 'x');
  assert.deepEqual([over.statusCode, over.json()], [413, { error: 'too-large' }]);
  const multibyte = await put(ctx, `${P}c`, 'ä'.repeat(8192));
  assert.deepEqual([multibyte.statusCode, multibyte.json()], [413, { error: 'too-large' }]);
  assert.deepEqual(Object.keys(await list(ctx)), [`${P}a`]);
});

test('import keeps server values, maps the legacy prefix and counts inserted rows', async (t) => {
  const ctx = await setup(t);
  await put(ctx, `${P}have`, 'server');
  const res = await call(
    ctx.app,
    'POST',
    '/api/preferences/import',
    {
      entries: {
        [`${P}have`]: 'browser',
        [`${P}new`]: { a: 1 },
        'satzwerk.1.old': 'legacy',
        'satzwerk.1.have': 'legacy',
        'satzwerk.1.both': 'legacy',
        [`${P}both`]: 'current',
        'other.key': 'ignored',
        [`${P}${'k'.repeat(600)}`]: 'long',
        [`${P}big`]: 'x'.repeat(16384),
      },
    },
    ctx.cookie,
  );
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { imported: 3 });
  assert.deepEqual(await list(ctx), {
    [`${P}have`]: 'server',
    [`${P}new`]: { a: 1 },
    [`${P}old`]: 'legacy',
    [`${P}both`]: 'current',
  });
  const again = await call(ctx.app, 'POST', '/api/preferences/import', { entries: { [`${P}new`]: 1 } }, ctx.cookie);
  assert.deepEqual(again.json(), { imported: 0 });
});

test('import rejects malformed bodies and more than 500 entries', async (t) => {
  const ctx = await setup(t);
  for (const body of [{}, { entries: [] }, { entries: 'x' }, { entries: null }]) {
    const res = await call(ctx.app, 'POST', '/api/preferences/import', body, ctx.cookie);
    assert.deepEqual([res.statusCode, res.json()], [400, { error: 'invalid' }], JSON.stringify(body));
  }
  const many = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${P}k${i}`, i]));
  const over = await call(ctx.app, 'POST', '/api/preferences/import', { entries: many(501) }, ctx.cookie);
  assert.deepEqual([over.statusCode, over.json()], [413, { error: 'too-large' }]);
  assert.deepEqual(await list(ctx), {});
  const ok = await call(ctx.app, 'POST', '/api/preferences/import', { entries: many(500) }, ctx.cookie);
  assert.deepEqual(ok.json(), { imported: 500 });
});
