import { test, expect } from '@playwright/test';
import { SETUP_CODE, PASSWORD, call } from './auth.js';

// Plain HTTP from a name that is not localhost, as on http://<LAN-IP>:4318: no secure context,
// so APIs such as crypto.randomUUID are missing. page.request would resolve replens.test outside
// the browser, so every call here goes through the page.
const MOCK = 'http://127.0.0.1:4398';
const TOKEN = 'ogt_' + 'a'.repeat(43);

let pageErrors = [];
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
});
test.afterEach(() => expect(pageErrors).toEqual([]));

async function importRoutine(page) {
  await page.getByRole('link', { name: 'Trainingsplan' }).click();
  await page.locator('#gymOpen').click();
  await page.getByRole('button', { name: 'Routinen abrufen' }).click();
  await expect(page.locator('#gymStatus')).toHaveText('1 Routinen geladen.');
  await page.locator('#gymRoutine').selectOption({ label: 'Mock Oberkörper' });
  await page.getByRole('button', { name: 'Plan übernehmen' }).click();
  await expect(page.locator('#planTitle')).toHaveText('Mock Oberkörper');
}

// A rejected Origin (403 origin) names the proxy settings instead of a generic failure.
async function expectOriginHint(page, path, submit) {
  await page.route(path, (route) => route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"origin"}' }), { times: 1 });
  await submit();
  await expect(page.getByRole('alert').filter({ hasText: 'REPLENS_TRUST_PROXY' })).toContainText('REPLENS_PUBLIC_URL');
}

test('setup, login, training and a stored mapping over plain http', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  expect(new URL(page.url()).hostname).toBe('replens.test');
  expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
  await expect(page.getByText('Diese Verbindung ist nicht verschlüsselt.')).toBeVisible();

  await expect(page.getByRole('heading', { name: 'Einrichten' })).toBeVisible();
  await page.getByLabel('Einrichtungscode').fill(SETUP_CODE);
  await page.getByLabel('Passwort').fill(PASSWORD);
  await expectOriginHint(page, '**/api/setup', () => page.getByRole('button', { name: 'Einrichten' }).click());
  await page.getByRole('button', { name: 'Einrichten' }).click();
  await expect(page.locator('#exercise')).toBeVisible();

  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await page.getByLabel('Passwort').fill(PASSWORD);
  await expectOriginHint(page, '**/api/login', () => page.getByRole('button', { name: 'Anmelden' }).click());
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.locator('#exercise')).toBeVisible();
  await expect(page.getByText('Diese Verbindung ist nicht verschlüsselt.')).toBeVisible();

  expect((await call(page, 'PUT', '/api/opengym', { base: MOCK, token: TOKEN })).status).toBe(200);
  await importRoutine(page);
  const mapped = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/preferences/') && r.ok());
  await page.getByLabel('Bewegungsprofil für Spezialübung').selectOption('squat');
  await mapped;

  await page.reload();
  await page.getByRole('link', { name: 'Training', exact: true }).click();
  await expect(page.locator('#exercise')).toBeVisible();
  await importRoutine(page);
  await expect(page.getByLabel('Bewegungsprofil für Spezialübung')).toHaveValue('squat');
});
