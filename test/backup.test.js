import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { openDatabase } from '../server/db.js'
import { createVault, loadSecretKey } from '../server/vault.js'

test('restore verification checks the database and matching key without creating missing files', (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'replens-restore-'))
  t.after(() => rmSync(dataDir, { recursive: true, force: true }))
  const verify = (key = '') => spawnSync(process.execPath, ['server/verify-backup.js'], {
    env: { ...process.env, REPLENS_DATA: dataDir, REPLENS_SECRET_KEY: key }, encoding: 'utf8',
  })
  const file = join(dataDir, 'replens.db')
  assert.notEqual(verify().status, 0)
  assert.equal(existsSync(file), false)
  const db = openDatabase(file)
  const key = loadSecretKey({ dataDir })
  const sealed = createVault(key).seal('test-only-token')
  db.prepare('INSERT INTO opengym VALUES(1, ?, ?, ?)').run('https://example.test', sealed, 'demo')
  db.close()
  assert.equal(verify().status, 0)
  const wrong = verify(Buffer.alloc(32).toString('base64'))
  assert.notEqual(wrong.status, 0)
  assert.doesNotMatch(wrong.stdout + wrong.stderr, /test-only-token/)
  const path = join(dataDir, 'secret.key')
  unlinkSync(path)
  assert.notEqual(verify().status, 0)
  assert.equal(existsSync(path), false)
  assert.equal(verify(key.toString('base64')).status, 0)
})
