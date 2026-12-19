// Run against a staged restore before switching volumes. Never migrate the
// database or generate a replacement key during verification.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { createVault, loadSecretKey } from './vault.js';

function verify(dataDir) {
  const db = new Database(join(dataDir, 'replens.db'), { readonly: true });
  try {
    if (db.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('SQLite integrity check failed.');
    const env = process.env.REPLENS_SECRET_KEY || readFileSync(join(dataDir, 'secret.key'), 'utf8');
    if (!env.trim()) throw new Error('Empty key file.');
    const vault = createVault(loadSecretKey({ env, dataDir }));
    const rows = db.prepare(`SELECT token_sealed AS sealed FROM opengym
      UNION ALL SELECT link_sealed FROM cameras
      UNION ALL SELECT payload FROM drafts`);
    let checked = 0;
    for (const { sealed } of rows.iterate()) {
      vault.open(sealed);
      checked++;
    }
    console.log(checked ? 'Database and encrypted records verified.' :
      'Database and key format verified. No encrypted records to check the key against.');
  } finally {
    db.close();
  }
}

try {
  verify(process.env.REPLENS_DATA || './data');
} catch (error) {
  console.error('Backup verification failed.', error.message);
  process.exitCode = 1;
}
