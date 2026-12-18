import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, chmod, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { openDatabase } from '../server/db.js';

async function tmp(t) {
  const dir = await mkdtemp(join(tmpdir(), 'replens-db-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('fresh database has all tables at version 2', async (t) => {
  const dir = await tmp(t);
  const db = openDatabase(join(dir, 'sub', 'replens.db'));
  t.after(() => db.close());
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
  for (const n of ['account', 'setup_code', 'sessions', 'opengym', 'cameras', 'preferences', 'drafts']) {
    assert.ok(tables.includes(n), n);
  }
  assert.equal(db.pragma('user_version', { simple: true }), 2);
  assert.equal(db.pragma('journal_mode', { simple: true }), 'wal');
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
});

test('reopening does not migrate again', async (t) => {
  const dir = await tmp(t);
  const file = join(dir, 'replens.db');
  const a = openDatabase(file);
  a.prepare("INSERT INTO preferences (key, value) VALUES ('k', 'v')").run();
  a.close();
  const b = openDatabase(file);
  t.after(() => b.close());
  assert.equal(b.pragma('user_version', { simple: true }), 2);
  assert.equal(b.prepare('SELECT value FROM preferences WHERE key = ?').get('k').value, 'v');
});

test('unwritable directory fails with path and REPLENS_DATA', { skip: process.getuid?.() === 0 }, async (t) => {
  const dir = await tmp(t);
  const ro = join(dir, 'ro');
  await mkdir(ro);
  await chmod(ro, 0o500);
  try {
    assert.throws(() => openDatabase(join(ro, 'replens.db')), (e) => /REPLENS_DATA/.test(e.message) && e.message.includes(ro));
  } finally {
    await chmod(ro, 0o700);
  }
});

test('a schema newer than this version is refused', async (t) => {
  const dir = await tmp(t);
  const file = join(dir, 'replens.db');
  const newer = new Database(file);
  newer.pragma('user_version = 7');
  newer.close();
  assert.throws(() => openDatabase(file), (e) => /neuere/.test(e.message) && /Schemaversion 7/.test(e.message) && e.message.includes(file));
  const again = new Database(file);
  t.after(() => again.close());
  assert.equal(again.pragma('user_version', { simple: true }), 7, 'the database is left as it was');
  assert.deepEqual(again.prepare("SELECT name FROM sqlite_master WHERE type='table'").all(), []);
});

test('an existing v1 database upgrades in place and retains preferences', async (t) => {
  const file = join(await tmp(t), 'old.db');
  const db = openDatabase(file);
  db.exec("DROP TABLE IF EXISTS drafts; PRAGMA user_version=1; INSERT INTO preferences VALUES ('old','true')");
  db.close();
  const migrated = openDatabase(file);
  t.after(() => migrated.close());
  assert.equal(migrated.pragma('user_version', { simple: true }), 2);
  assert.equal(migrated.prepare("SELECT value FROM preferences WHERE key='old'").get().value, 'true');
  assert.deepEqual(migrated.prepare('SELECT * FROM drafts').all(), []);
});
