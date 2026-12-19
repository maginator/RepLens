import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

export const DATA_DIR = join(tmpdir(), 'replens-e2e-data');
export const INSECURE_DATA_DIR = join(tmpdir(), 'replens-e2e-insecure-data');
export const APP_PORT = 4399;
export const MOCK_PORT = 4398;
// A second server without an account, opened as http://replens.test:4396: a plain-HTTP origin
// that is not localhost, so the page runs outside a secure context (as on a LAN address).
export const INSECURE_PORT = 4396;
const FAKE_MEDIA = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];

// One worker, tests run against one server that starts without an account: settings.spec.js
// runs first and its setup test creates it, the other specs sign in with that password.
// insecure.spec.js has its own server, so it sees the setup screen too.
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.js',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  globalTeardown: './teardown.js',
  use: {
    baseURL: `http://127.0.0.1:${APP_PORT}`,
    // The German specs pin the browser language; english.spec.js overrides it.
    locale: 'de-DE',
    launchOptions: { args: FAKE_MEDIA },
  },
  projects: [
    { name: 'setup', testMatch: 'settings.spec.js', use: { browserName: 'chromium' } },
    {
      name: 'chromium',
      testIgnore: ['settings.spec.js', 'insecure.spec.js', 'english.spec.js'],
      dependencies: ['setup'],
      use: { browserName: 'chromium' },
    },
    {
      // An English browser, after the German specs: they expect no account language.
      name: 'english',
      testMatch: 'english.spec.js',
      dependencies: ['chromium'],
      use: { browserName: 'chromium', locale: 'en-US' },
    },
    {
      name: 'insecure',
      testMatch: 'insecure.spec.js',
      use: {
        browserName: 'chromium',
        baseURL: `http://replens.test:${INSECURE_PORT}`,
        launchOptions: { args: [...FAKE_MEDIA, '--host-resolver-rules=MAP replens.test 127.0.0.1'] },
      },
    },
  ],
  webServer: [
    {
      command: 'node e2e/mock-opengym.js',
      cwd: '..',
      env: { MOCK_OPENGYM_PORT: String(MOCK_PORT) },
      port: MOCK_PORT,
      reuseExistingServer: false,
    },
    {
      command: `npm run build:e2e && rm -rf "${DATA_DIR}" && mkdir -p "${DATA_DIR}" && node e2e/serve.mjs`,
      cwd: '..',
      env: {
        REPLENS_DATA: DATA_DIR,
        REPLENS_SETUP_CODE: 'TEST-2345',
        REPLENS_HOST: '127.0.0.1',
        REPLENS_PORT: String(APP_PORT),
      },
      url: `http://127.0.0.1:${APP_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      // Starts after the server above, so dist/e2e is built.
      command: `rm -rf "${INSECURE_DATA_DIR}" && mkdir -p "${INSECURE_DATA_DIR}" && node e2e/serve.mjs`,
      cwd: '..',
      env: {
        REPLENS_DATA: INSECURE_DATA_DIR,
        REPLENS_SETUP_CODE: 'TEST-2345',
        REPLENS_HOST: '127.0.0.1',
        REPLENS_PORT: String(INSECURE_PORT),
      },
      url: `http://127.0.0.1:${INSECURE_PORT}/api/health`,
      reuseExistingServer: false,
    },
  ],
});
