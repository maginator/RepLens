import { mkdirSync, accessSync, constants } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';

const MIGRATIONS = [
  `
  CREATE TABLE account (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    password_hash TEXT NOT NULL,
    changed_at INTEGER NOT NULL
  );
  CREATE TABLE setup_code (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    code_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    last_used INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE opengym (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    base TEXT NOT NULL,
    token_sealed TEXT NOT NULL,
    scope TEXT NOT NULL
  );
  CREATE TABLE cameras (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    link_sealed TEXT NOT NULL,
    fingerprint TEXT,
    pem TEXT,
    frame TEXT NOT NULL DEFAULT 'original',
    position INTEGER NOT NULL
  );
  CREATE TABLE preferences (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
];

function dataDirError(dir, cause) {
  return new Error(`Das Datenverzeichnis ${dir} ist nicht beschreibbar. Prüfe REPLENS_DATA und die Rechte des Volumes (${cause.code ?? cause.message}).`);
}

export function openDatabase(file) {
  const dir = dirname(file);
  try {
    mkdirSync(dir, { recursive: true });
    accessSync(dir, constants.W_OK);
  } catch (cause) {
    throw dataDirError(dir, cause);
  }
  let db;
  try {
    db = new Database(file);
  } catch (cause) {
    throw dataDirError(dir, cause);
  }
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  const version = db.pragma('user_version', { simple: true });
  for (let i = version; i < MIGRATIONS.length; i++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[i]);
      db.pragma(`user_version = ${i + 1}`);
    })();
  }
  return db;
}
