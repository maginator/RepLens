import { PREF_PREFIX, LEGACY_PREFIX } from '../shared/preferences.js';

const MAX_KEY = 512;
const MAX_VALUE_BYTES = 16 * 1024;
const MAX_IMPORT_ENTRIES = 500;

const fail = (status, code) => Object.assign(Error(), { status, code });

function checkKey(key) {
  if (typeof key !== 'string' || !key.startsWith(PREF_PREFIX) || key.length > MAX_KEY) throw fail(400, 'invalid');
  return key;
}

// JSON text of a value, or null when it is not storable (undefined) or over the size limit.
function encode(value) {
  const json = JSON.stringify(value);
  if (json === undefined) return { json: null, tooLarge: false };
  return Buffer.byteLength(json, 'utf8') > MAX_VALUE_BYTES ? { json: null, tooLarge: true } : { json, tooLarge: false };
}

export function createPreferences({ db }) {
  return async function preferenceRoutes(app) {
    const guard = { preHandler: app.requireSession };
    const guarded = (handler) => async (req, reply) => {
      try {
        return await handler(req, reply);
      } catch (error) {
        if (reply.sent) return reply;
        if (error?.status === 400) return reply.code(400).send({ error: 'invalid' });
        if (error?.status === 413) return reply.code(413).send({ error: 'too-large' });
        req.log.error({ err: { message: error?.message } }, 'preference route failed');
        return reply.code(500).send({ error: 'internal' });
      }
    };
    // Body parse failures (malformed JSON, empty body) come back as the fixed error bodies of these routes.
    const errorHandler = (error, _req, reply) => {
      if (error.statusCode === 413) return reply.code(413).send({ error: 'too-large' });
      if (error.statusCode === 400) return reply.code(400).send({ error: 'invalid' });
      return reply.send(error);
    };

    app.get('/api/preferences', guard, guarded(async () => {
      const out = {};
      for (const row of db.prepare('SELECT key, value FROM preferences ORDER BY key').all()) out[row.key] = JSON.parse(row.value);
      return out;
    }));

    app.put('/api/preferences/:key', { ...guard, bodyLimit: 20480, errorHandler }, guarded(async (req) => {
      const key = checkKey(req.params.key);
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body) || !('value' in body)) throw fail(400, 'invalid');
      const { json, tooLarge } = encode(body.value);
      if (tooLarge) throw fail(413, 'too-large');
      if (json === null) throw fail(400, 'invalid');
      db.prepare('INSERT INTO preferences (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, json);
      return { ok: true };
    }));

    app.delete('/api/preferences/:key', { ...guard, errorHandler }, guarded(async (req) => {
      db.prepare('DELETE FROM preferences WHERE key = ?').run(checkKey(req.params.key));
      return { ok: true };
    }));

    app.post('/api/preferences/import', { ...guard, bodyLimit: 1048576, errorHandler }, guarded(async (req) => {
      const entries = req.body?.entries;
      if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw fail(400, 'invalid');
      const keys = Object.keys(entries);
      if (keys.length > MAX_IMPORT_ENTRIES) throw fail(413, 'too-large');

      // Current-prefix entries win over legacy ones that map to the same key.
      const wanted = new Map();
      for (const key of keys) {
        if (!key.startsWith(LEGACY_PREFIX)) continue;
        wanted.set(PREF_PREFIX + key.slice(LEGACY_PREFIX.length), entries[key]);
      }
      for (const key of keys) if (key.startsWith(PREF_PREFIX)) wanted.set(key, entries[key]);

      const insert = db.prepare('INSERT OR IGNORE INTO preferences (key, value) VALUES (?, ?)');
      let imported = 0;
      db.exec('BEGIN');
      try {
        for (const [key, value] of wanted) {
          if (key.length > MAX_KEY) continue;
          const { json } = encode(value);
          if (json === null) continue;
          imported += insert.run(key, json).changes;
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return { imported };
    }));
  };
}
