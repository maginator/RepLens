import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, ConfigError } from '../server/config.js';

test('defaults', () => {
  const c = loadConfig({});
  assert.equal(c.port, 4318);
  assert.equal(c.host, '0.0.0.0');
  assert.equal(c.dataDir, './data');
  assert.equal(c.tls.mode, 'off');
  assert.deepEqual(c.tls.hosts, []);
  assert.equal(c.trustProxy, false);
  assert.equal(c.opengymAllowHttp, false);
  assert.equal(c.publicUrl, null);
  assert.equal(c.setupCode, null);
  assert.equal(c.secretKey, null);
});

test('parses values', () => {
  const c = loadConfig({
    REPLENS_PORT: '8080',
    REPLENS_DATA: '/data',
    REPLENS_TLS: 'self-signed',
    REPLENS_TLS_HOSTS: 'a.lan, 10.0.0.2',
    REPLENS_TRUST_PROXY: '1',
    REPLENS_OPENGYM_ALLOW_HTTP: 'true',
    REPLENS_PUBLIC_URL: 'https://gym.example.com',
    REPLENS_SETUP_CODE: 'abcd-2345',
    REPLENS_SECRET_KEY: 'k',
  });
  assert.equal(c.port, 8080);
  assert.equal(c.dataDir, '/data');
  assert.equal(c.tls.mode, 'self-signed');
  assert.deepEqual(c.tls.hosts, ['a.lan', '10.0.0.2']);
  assert.equal(c.trustProxy, true);
  assert.equal(c.opengymAllowHttp, true);
  assert.ok(c.publicUrl instanceof URL);
  assert.equal(c.publicUrl.origin, 'https://gym.example.com');
  assert.equal(c.setupCode, 'abcd-2345');
  assert.equal(c.secretKey, 'k');
});

test('file mode reads cert and key paths', () => {
  const c = loadConfig({ REPLENS_TLS: 'file', REPLENS_TLS_CERT: '/c.pem', REPLENS_TLS_KEY: '/k.pem' });
  assert.equal(c.tls.cert, '/c.pem');
  assert.equal(c.tls.key, '/k.pem');
});

test('invalid values throw ConfigError naming the variable', () => {
  for (const port of ['0', '65536', 'abc', '1.5']) {
    assert.throws(() => loadConfig({ REPLENS_PORT: port }), (e) => e instanceof ConfigError && /REPLENS_PORT/.test(e.message));
  }
  assert.throws(() => loadConfig({ REPLENS_TLS: 'bogus' }), /REPLENS_TLS/);
  assert.throws(() => loadConfig({ REPLENS_TLS: 'file' }), /REPLENS_TLS_CERT/);
  assert.throws(() => loadConfig({ REPLENS_TLS: 'file', REPLENS_TLS_CERT: '/c' }), /REPLENS_TLS_KEY/);
  assert.throws(() => loadConfig({ REPLENS_PUBLIC_URL: 'ftp://x' }), /REPLENS_PUBLIC_URL/);
  assert.throws(() => loadConfig({ REPLENS_PUBLIC_URL: 'nonsense' }), /REPLENS_PUBLIC_URL/);
});

test('setup code must be at least 8 characters and not the compose placeholder', () => {
  for (const code of ['abc', '1234567', 'ändere-mich', 'change-me', 'CHANGE-ME']) {
    assert.throws(
      () => loadConfig({ REPLENS_SETUP_CODE: code }),
      (e) => e instanceof ConfigError && /REPLENS_SETUP_CODE/.test(e.message) && /at least 8 characters/.test(e.message) && !e.message.includes(code),
      code,
    );
  }
  assert.equal(loadConfig({ REPLENS_SETUP_CODE: '12345678' }).setupCode, '12345678');
  assert.equal(loadConfig({ REPLENS_SETUP_CODE: '' }).setupCode, null);
});
