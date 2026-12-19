import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

const SCRYPT = { N: 16384, r: 8, p: 1 };
const KEY_LENGTH = 64;
const MIN_PASSWORD = 10;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COOKIE = 'replens_session';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const TOUCH_MS = 60 * 1000;
const ATTEMPT_WINDOW_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, KEY_LENGTH, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const parts = typeof stored === 'string' ? stored.split('$') : [];
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [N, r, p] = parts.slice(1, 4).map(Number);
  if (N !== SCRYPT.N || r !== SCRYPT.r || p !== SCRYPT.p) return false;
  const salt = Buffer.from(parts[4], 'base64');
  const expected = Buffer.from(parts[5], 'base64');
  if (expected.length !== KEY_LENGTH) return false;
  const actual = await scryptAsync(password, salt, KEY_LENGTH, { N, r, p });
  return timingSafeEqual(actual, expected);
}

function sha256(text) {
  return createHash('sha256').update(text).digest('hex');
}

function sameHash(a, b) {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}

function normalizeCode(code) {
  return code.trim().toUpperCase();
}

function generateCode() {
  let code = '';
  for (let i = 0; i < 8; i++) {
    if (i === 4) code += '-';
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

function storeSetupCode(db, code) {
  db.prepare('INSERT OR REPLACE INTO setup_code (id, code_hash, created_at) VALUES (1, ?, ?)').run(
    sha256(normalizeCode(code)),
    Date.now(),
  );
}

function hasAccount(db) {
  return db.prepare('SELECT 1 FROM account WHERE id = 1').get() !== undefined;
}

export function prepareSetupCode(db, config, log) {
  if (hasAccount(db)) {
    db.prepare('DELETE FROM setup_code').run();
    return null;
  }
  if (config.setupCode) {
    storeSetupCode(db, config.setupCode);
    return null;
  }
  const code = generateCode();
  storeSetupCode(db, code);
  log.info(`Setup code: ${code} (valid until the account is created)`);
  return code;
}

export function resetPassword(db) {
  const code = generateCode();
  db.transaction(() => {
    db.prepare('DELETE FROM account').run();
    db.prepare('DELETE FROM sessions').run();
    storeSetupCode(db, code);
  })();
  return code;
}

// Every attempt is counted the moment it starts, before any await, so parallel
// requests cannot slip past the limit while scrypt runs. A successful attempt
// releases its slot again; a failed one keeps it for the rest of the window.
function createAttemptLimit(clock) {
  const attempts = new Map();
  const recent = (ip, now) => (attempts.get(ip) ?? []).filter((a) => a.at > now - ATTEMPT_WINDOW_MS);
  return {
    reserve(ip) {
      const now = clock();
      for (const key of attempts.keys()) {
        if (!recent(key, now).length) attempts.delete(key);
      }
      const list = recent(ip, now);
      if (list.length >= MAX_ATTEMPTS) {
        attempts.set(ip, list);
        return null;
      }
      const attempt = { at: now };
      attempts.set(ip, [...list, attempt]);
      return function release() {
        const current = attempts.get(ip);
        if (!current) return;
        const rest = current.filter((a) => a !== attempt);
        if (rest.length) attempts.set(ip, rest);
        else attempts.delete(ip);
      };
    },
  };
}

function isPassword(value) {
  return typeof value === 'string' && value.length >= MIN_PASSWORD;
}

export function createAuth({ db, config, clock = Date.now }) {
  const attempts = createAttemptLimit(clock);

  function secure(request) {
    return request.protocol === 'https' || config.publicUrl?.protocol === 'https:';
  }

  function setCookie(request, reply, token) {
    reply.setCookie(COOKIE, token, {
      httpOnly: true,
      sameSite: 'strict',
      path: '/',
      secure: secure(request),
      maxAge: SESSION_MS / 1000,
    });
  }

  function startSession(request, reply) {
    const now = clock();
    const token = randomBytes(32).toString('base64url');
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
    db.prepare('INSERT INTO sessions (token_hash, created_at, last_used, expires_at) VALUES (?, ?, ?, ?)').run(
      sha256(token),
      now,
      now,
      now + SESSION_MS,
    );
    setCookie(request, reply, token);
  }

  function currentSession(request, reply) {
    const token = request.cookies[COOKIE];
    if (!token) return null;
    const tokenHash = sha256(token);
    const row = db.prepare('SELECT last_used, expires_at FROM sessions WHERE token_hash = ?').get(tokenHash);
    if (!row) return null;
    const now = clock();
    if (row.expires_at <= now) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }
    if (now - row.last_used >= TOUCH_MS) {
      db.prepare('UPDATE sessions SET last_used = ?, expires_at = ? WHERE token_hash = ?').run(now, now + SESSION_MS, tokenHash);
      setCookie(request, reply, token);
    }
    return { tokenHash };
  }

  async function requireSession(request, reply) {
    const session = currentSession(request, reply);
    if (!session) return reply.code(401).send({ error: 'unauthenticated' });
    request.session = session;
  }

  function reserveAttempt(request, reply) {
    const release = attempts.reserve(request.ip);
    if (!release) reply.code(429).send({ error: 'too-many-attempts' });
    return release;
  }

  async function authRoutes(app) {
    app.get('/api/session', async (request, reply) => ({
      setup: !hasAccount(db),
      authenticated: currentSession(request, reply) !== null,
    }));

    app.post('/api/setup', async (request, reply) => {
      const { code, password } = request.body ?? {};
      if (hasAccount(db)) return reply.code(409).send({ error: 'already-set-up' });
      const release = reserveAttempt(request, reply);
      if (!release) return reply;
      const row = db.prepare('SELECT code_hash FROM setup_code WHERE id = 1').get();
      if (typeof code !== 'string' || !row || !sameHash(sha256(normalizeCode(code)), row.code_hash)) {
        return reply.code(403).send({ error: 'invalid-code' });
      }
      release();
      if (!isPassword(password)) return reply.code(400).send({ error: 'weak-password' });
      const hash = await hashPassword(password);
      const created = db.transaction(() => {
        if (hasAccount(db)) return false;
        db.prepare('INSERT INTO account (id, password_hash, changed_at) VALUES (1, ?, ?)').run(hash, clock());
        db.prepare('DELETE FROM setup_code').run();
        return true;
      })();
      if (!created) return reply.code(409).send({ error: 'already-set-up' });
      startSession(request, reply);
      return { ok: true };
    });

    app.post('/api/login', async (request, reply) => {
      const { password } = request.body ?? {};
      const account = db.prepare('SELECT password_hash FROM account WHERE id = 1').get();
      if (!account) return reply.code(409).send({ error: 'setup-required' });
      const release = reserveAttempt(request, reply);
      if (!release) return reply;
      if (typeof password !== 'string' || !(await verifyPassword(password, account.password_hash))) {
        return reply.code(401).send({ error: 'wrong-password' });
      }
      release();
      startSession(request, reply);
      return { ok: true };
    });

    app.post('/api/logout', async (request, reply) => {
      const token = request.cookies[COOKIE];
      if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
      reply.clearCookie(COOKIE, { path: '/', httpOnly: true, sameSite: 'strict', secure: secure(request) });
      return { ok: true };
    });

    app.post('/api/password', { preHandler: requireSession }, async (request, reply) => {
      const { current, next } = request.body ?? {};
      const release = reserveAttempt(request, reply);
      if (!release) return reply;
      const account = db.prepare('SELECT password_hash FROM account WHERE id = 1').get();
      if (typeof current !== 'string' || !account || !(await verifyPassword(current, account.password_hash))) {
        return reply.code(403).send({ error: 'wrong-password' });
      }
      release();
      if (!isPassword(next)) return reply.code(400).send({ error: 'weak-password' });
      const hash = await hashPassword(next);
      db.transaction(() => {
        db.prepare('UPDATE account SET password_hash = ?, changed_at = ? WHERE id = 1').run(hash, clock());
        db.prepare('DELETE FROM sessions WHERE token_hash != ?').run(request.session.tokenHash);
      })();
      return { ok: true };
    });
  }

  return { requireSession, authRoutes };
}
