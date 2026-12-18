import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

export const DATA_DIR = join(tmpdir(), 'replens-e2e-data');
export const APP_PORT = 4399;
export const MOCK_PORT = 4398;

// One worker, tests run against one server that starts without an account: settings.spec.js
// runs first and its setup test creates it, the other specs sign in with that password.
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
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
  projects: [
    { name: 'setup', testMatch: 'settings.spec.js', use: { browserName: 'chromium' } },
    {
      name: 'chromium',
      testIgnore: 'settings.spec.js',
      dependencies: ['setup'],
      use: { browserName: 'chromium' },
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
      command: `npm run build:e2e && rm -rf "${DATA_DIR}" && mkdir -p "${DATA_DIR}" && node server/index.js`,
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
  ],
});
