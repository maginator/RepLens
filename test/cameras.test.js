import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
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
const LINK = 'rtsp://user:p%40ss@192.168.1.1:7447/Example?x=3';
const SECURE = 'rtsps://10.1.2.3:7441/Test?enableSrtp';

function fakeChild() {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.exitCode = null;
  child.killed = false;
  child.kill = () => {
    child.killed = true;
    child.exitCode = 0;
    setImmediate(() => child.emit('close'));
  };
  return child;
}

async function setup(t, { deps = {}, key = randomBytes(32), listen = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'replens-cam-'));
  const db = openDatabase(join(dir, 'replens.db'));
  const state = { children: [], opened: [], cert: { name: 'cam', fingerprint: 'AA', pem: 'PEM' } };
  const config = { ...loadConfig({}), dataDir: dir };
  const app = await buildApp({
    config,
    db,
    vault: createVault(key),
    log: false,
    webRoot: join(dir, 'missing-web'),
    deps: {
      resolve: async () => ({ address: '172.18.0.4', family: 4 }),
      inspect: async () => state.cert,
      openCamera: (url, cert) => {
        state.opened.push({ url, cert });
        const child = fakeChild();
        state.children.push(child);
        return child;
      },
      timeouts: { first: 40, between: 40 },
      ...deps,
    },
  });
  t.after(() => app.close());
  t.after(async () => {
    db.close();
    await rm(dir, { recursive: true, force: true });
  });
  const code = prepareSetupCode(db, config, { info: () => {} });
  const res = await call(app, 'POST', '/api/setup', { code, password: 'richtig-lang' });
  const cookie = res.cookies.find((c) => c.name === 'replens_session').value;
  let base;
  if (listen) {
    await app.listen({ port: 0, host: '127.0.0.1' });
    base = `http://127.0.0.1:${app.server.address().port}`;
  }
  return { app, db, state, cookie, base };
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

async function add(ctx, link = LINK, extra = {}) {
  const res = await call(ctx.app, 'POST', '/api/cameras', { name: 'Flur', link, ...extra }, ctx.cookie);
  assert.equal(res.statusCode, 201);
  return res.json().id;
}

// Streams run against a real listener: the response is hijacked and written to the raw socket.
const stream = (ctx, id, signal) =>
  fetch(`${ctx.base}/api/cameras/${id}/stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ctx.base, cookie: `replens_session=${ctx.cookie}` },
    body: '{}',
    signal,
  });

test('camera routes need a session', async (t) => {
  const ctx = await setup(t);
  assert.equal((await call(ctx.app, 'GET', '/api/cameras')).statusCode, 401);
});

test('camera links are sealed and never listed', async (t) => {
  const ctx = await setup(t);
  const id = await add(ctx);
  const raw = JSON.stringify(ctx.db.prepare('SELECT * FROM cameras').all());
  assert.doesNotMatch(raw, /p%40ss|192\.168\.1\.1|Example/);
  const list = await call(ctx.app, 'GET', '/api/cameras', null, ctx.cookie);
  assert.deepEqual(list.json(), [{ id, name: 'Flur', secure: false, trusted: false, frame: 'original', position: 0 }]);
  assert.doesNotMatch(list.body, /p%40ss|192\.168/);
  assert.deepEqual((await call(ctx.app, 'GET', `/api/cameras/${id}/link`, null, ctx.cookie)).json(), { link: LINK });
  const second = await add(ctx, SECURE, { frame: 'left' });
  const items = (await call(ctx.app, 'GET', '/api/cameras', null, ctx.cookie)).json();
  assert.deepEqual(items.map((c) => [c.id, c.secure, c.position, c.frame]), [[id, false, 0, 'original'], [second, true, 1, 'left']]);
});

test('invalid links are rejected without echo', async (t) => {
  const ctx = await setup(t);
  const res = await call(ctx.app, 'POST', '/api/cameras', { name: 'x', link: 'rtsp://8.8.8.8/secret' }, ctx.cookie);
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.json(), { error: 'invalid-link' });
  assert.doesNotMatch(res.body, /secret/);
  const id = await add(ctx);
  const patch = await call(ctx.app, 'PATCH', `/api/cameras/${id}`, { link: 'rtsp://8.8.8.8/secret' }, ctx.cookie);
  assert.equal(patch.statusCode, 400);
  assert.doesNotMatch(patch.body, /secret/);
});

test('names and frames are validated, unknown ids are 404', async (t) => {
  const ctx = await setup(t);
  for (const body of [{ name: '  ' }, { name: 'a'.repeat(81) }, { name: 5 }, { frame: 'diagonal' }]) {
    const res = await call(ctx.app, 'POST', '/api/cameras', { name: 'ok', link: LINK, ...body }, ctx.cookie);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.json(), { error: 'invalid' });
  }
  const id = await add(ctx);
  assert.equal((await call(ctx.app, 'PATCH', `/api/cameras/${id}`, { name: ' Neu ', frame: 'right', position: 3 }, ctx.cookie)).statusCode, 200);
  assert.deepEqual((await call(ctx.app, 'GET', '/api/cameras', null, ctx.cookie)).json()[0], { id, name: 'Neu', secure: false, trusted: false, frame: 'right', position: 3 });
  assert.equal((await call(ctx.app, 'PATCH', `/api/cameras/${id}`, { frame: 'x' }, ctx.cookie)).statusCode, 400);
  for (const [method, url] of [['GET', '/link'], ['PATCH', ''], ['DELETE', ''], ['POST', '/trust'], ['DELETE', '/trust'], ['POST', '/stream']]) {
    const res = await call(ctx.app, method, `/api/cameras/nope${url}`, {}, ctx.cookie);
    assert.equal(res.statusCode, 404, method + url);
    assert.deepEqual(res.json(), { error: 'not-found' });
  }
  assert.equal((await call(ctx.app, 'DELETE', `/api/cameras/${id}`, null, ctx.cookie)).statusCode, 200);
  assert.deepEqual((await call(ctx.app, 'GET', '/api/cameras', null, ctx.cookie)).json(), []);
});

test('secure camera needs confirmed certificate', async (t) => {
  const ctx = await setup(t, { listen: true });
  const id = await add(ctx, SECURE);
  let res = await stream(ctx, id);
  assert.equal(res.status, 409);
  assert.equal(res.headers.get('x-certificate-sha256'), 'AA');
  assert.equal(ctx.state.opened.length, 0);
  res = await call(ctx.app, 'POST', `/api/cameras/${id}/trust`, { fingerprint: 'XX' }, ctx.cookie);
  assert.equal(res.statusCode, 409);
  assert.equal(res.headers['x-certificate-sha256'], 'AA');
  res = await call(ctx.app, 'POST', `/api/cameras/${id}/trust`, { fingerprint: 'AA' }, ctx.cookie);
  assert.equal(res.statusCode, 200);
  assert.equal((await call(ctx.app, 'GET', '/api/cameras', null, ctx.cookie)).json()[0].trusted, true);
  assert.deepEqual(ctx.db.prepare('SELECT fingerprint, pem FROM cameras').get(), { fingerprint: 'AA', pem: 'PEM' });
  const controller = new AbortController();
  const pending = stream(ctx, id, controller.signal);
  while (!ctx.state.children.length) await new Promise((r) => setTimeout(r, 5));
  ctx.state.children[0].stdout.write('frame');
  res = await pending;
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/octet-stream');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(new TextDecoder().decode((await res.body.getReader().read()).value), 'frame');
  assert.deepEqual(ctx.state.opened[0].cert, { name: 'cam', fingerprint: 'AA', pem: 'PEM' });
  assert.match(ctx.state.opened[0].url, /^rtsps:\/\/10\.1\.2\.3:7441\/Test/);
  controller.abort();
  // The certificate changed on the camera.
  ctx.state.cert = { name: 'cam', fingerprint: 'BB', pem: 'P2' };
  res = await stream(ctx, id);
  assert.equal(res.status, 409);
  assert.equal(res.headers.get('x-certificate-sha256'), 'BB');
  res = await call(ctx.app, 'POST', `/api/cameras/${id}/trust`, { fingerprint: 'AA' }, ctx.cookie);
  assert.equal(res.statusCode, 409);
  assert.equal(res.headers['x-certificate-sha256'], 'BB');
  // Removing trust or changing the link drops the confirmation.
  ctx.state.cert = { name: 'cam', fingerprint: 'AA', pem: 'PEM' };
  await call(ctx.app, 'POST', `/api/cameras/${id}/trust`, { fingerprint: 'AA' }, ctx.cookie);
  await call(ctx.app, 'PATCH', `/api/cameras/${id}`, { link: 'rtsps://10.1.2.4:7441/Other' }, ctx.cookie);
  assert.equal((await call(ctx.app, 'GET', '/api/cameras', null, ctx.cookie)).json()[0].trusted, false);
  await call(ctx.app, 'POST', `/api/cameras/${id}/trust`, { fingerprint: 'AA' }, ctx.cookie);
  await call(ctx.app, 'DELETE', `/api/cameras/${id}/trust`, null, ctx.cookie);
  assert.deepEqual(ctx.db.prepare('SELECT fingerprint, pem FROM cameras').get(), { fingerprint: null, pem: null });
});

test('inspection failure is 525 and open failure 503', async (t) => {
  const ctx = await setup(t, { listen: true, deps: { inspect: async () => { throw Error(); }, openCamera: () => { throw Error(); } } });
  assert.equal((await stream(ctx, await add(ctx, SECURE))).status, 525);
  assert.equal((await stream(ctx, await add(ctx))).status, 503);
});

test('ended streams free their slot', async (t) => {
  const ctx = await setup(t, { listen: true, deps: { timeouts: { first: 5000, between: 5000 } } });
  const id = await add(ctx);
  const open = async () => {
    const controller = new AbortController();
    const index = ctx.state.children.length;
    const pending = stream(ctx, id, controller.signal);
    while (ctx.state.children.length === index) await new Promise((r) => setTimeout(r, 5));
    ctx.state.children[index].stdout.write('x');
    return { res: await pending, controller, child: ctx.state.children[index] };
  };
  const a = await open();
  const b = await open();
  assert.equal(a.res.status, 200);
  assert.equal(b.res.status, 200);
  const full = await stream(ctx, id);
  assert.equal(full.status, 429);
  await full.text();
  a.child.emit('close');
  b.child.emit('close');
  await a.res.body.cancel().catch(() => {});
  await b.res.body.cancel().catch(() => {});
  a.controller.abort();
  b.controller.abort();
  const c = await open();
  assert.equal(c.res.status, 200);
  c.controller.abort();
});

test('a stream without data ends with 504 and frees the slot', async (t) => {
  const ctx = await setup(t, { listen: true });
  const id = await add(ctx);
  const res = await stream(ctx, id);
  assert.equal(res.status, 504);
  assert.equal(ctx.state.children[0].killed, true);
  assert.equal((await stream(ctx, id)).status, 504);
});

test('aborting the preview stops the decoder', async (t) => {
  const ctx = await setup(t, { listen: true, deps: { timeouts: { first: 5000, between: 5000 } } });
  const id = await add(ctx);
  const controller = new AbortController();
  const pending = stream(ctx, id, controller.signal);
  while (!ctx.state.children.length) await new Promise((r) => setTimeout(r, 5));
  ctx.state.children[0].stdout.write('frame');
  const res = await pending;
  await res.body.getReader().read();
  controller.abort();
  while (!ctx.state.children[0].killed) await new Promise((r) => setTimeout(r, 5));
});

test('an unreadable secret lists the camera and answers 409 on use', async (t) => {
  const ctx = await setup(t, { listen: true });
  const id = await add(ctx);
  ctx.db.prepare('UPDATE cameras SET link_sealed = ?').run('garbage');
  const list = await call(ctx.app, 'GET', '/api/cameras', null, ctx.cookie);
  assert.equal(list.statusCode, 200);
  assert.equal(list.json()[0].secure, null);
  const link = await call(ctx.app, 'GET', `/api/cameras/${id}/link`, null, ctx.cookie);
  assert.equal(link.statusCode, 409);
  assert.deepEqual(link.json(), { error: 'secret-unreadable' });
  assert.equal((await stream(ctx, id)).status, 409);
});

function fakeReply({ full = false } = {}) {
  const raw = new EventEmitter();
  Object.assign(raw, { headersSent: false, writableEnded: false, destroyed: false, written: [] });
  raw.setHeader = () => {};
  raw.writeHead = (status) => {
    raw.status = status;
    raw.headersSent = true;
  };
  raw.write = (chunk) => {
    if (raw.writableEnded) raw.emit('error', Object.assign(Error('write after end'), { code: 'ERR_STREAM_WRITE_AFTER_END' }));
    raw.written.push(chunk);
    return !full;
  };
  raw.end = () => {
    raw.writableEnded = true;
  };
  return { raw, getHeaders: () => ({}), hijack() {} };
}

const LAN = 'rtsp://192.168.1.1:7447/Example';

test('a full response pauses the decoder output until drain', async () => {
  const { streamCamera } = await import('../server/rtsp.js');
  const child = fakeChild();
  const reply = fakeReply({ full: true });
  const limiter = { active: 0 };
  await streamCamera({ link: LAN, open: () => child, limiter, reply, timeouts: { first: 5000, between: 5000 } });
  child.stdout.write('a');
  await new Promise((r) => setImmediate(r));
  assert.equal(child.stdout.isPaused(), true);
  reply.raw.emit('drain');
  assert.equal(child.stdout.isPaused(), false);
  child.kill();
  await new Promise((r) => setImmediate(r));
});

test('a chunk after the first-frame timeout neither crashes nor leaks the slot', async () => {
  const { streamCamera } = await import('../server/rtsp.js');
  const child = fakeChild();
  const reply = fakeReply();
  const limiter = { active: 0 };
  await streamCamera({ link: LAN, open: () => child, limiter, reply, timeouts: { first: 20, between: 20 } });
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(reply.raw.status, 504);
  child.stdout.write('late');
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(reply.raw.written, []);
  assert.equal(limiter.active, 0);
});

// Like a real ChildProcess: 'close' only follows once stdout has closed, so a paused stdout never closes.
function realisticChild() {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.exitCode = null;
  child.killed = false;
  child.stdout.once('close', () => setImmediate(() => child.emit('close')));
  child.kill = () => {
    child.killed = true;
    child.exitCode = 0;
    setImmediate(() => child.emit('exit'));
  };
  return child;
}

for (const [label, stop] of [
  ['the stall timer', async () => new Promise((r) => setTimeout(r, 60))],
  ['a client disconnect', async (reply) => reply.raw.emit('close')],
]) {
  test(`a paused stream stopped by ${label} frees its slot`, async () => {
    const { streamCamera } = await import('../server/rtsp.js');
    const child = realisticChild();
    const reply = fakeReply({ full: true });
    const limiter = { active: 0 };
    await streamCamera({ link: LAN, open: () => child, limiter, reply, timeouts: { first: 20, between: 20 } });
    child.stdout.write('a');
    await new Promise((r) => setImmediate(r));
    assert.equal(child.stdout.isPaused(), true);
    assert.equal(limiter.active, 1);
    await stop(reply);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(child.killed, true);
    assert.equal(limiter.active, 0);
  });
}
