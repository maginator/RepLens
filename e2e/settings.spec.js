import { test, expect } from '@playwright/test';
import { PASSWORD } from './auth.js';

const CODE = 'TEST-2345';
const TOKEN = 'ogt_' + 'a'.repeat(43);
const MOCK = 'http://127.0.0.1:4398';
let password = 'first-password-1';

test.describe.configure({ mode: 'serial' });

async function signIn(page) {
  await page.goto('/');
  await page.getByLabel('Passwort').fill(password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Training' })).toBeVisible();
}

test('first start asks for the setup code', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Einrichten' })).toBeVisible();

  await page.getByLabel('Einrichtungscode').fill('WRONG-0000');
  await page.getByLabel('Passwort').fill(password);
  await page.getByRole('button', { name: 'Einrichten' }).click();
  await expect(page.getByRole('alert')).toContainText('Einrichtungscode stimmt nicht');

  await page.getByLabel('Einrichtungscode').fill(CODE);
  await page.getByRole('button', { name: 'Einrichten' }).click();
  await expect(page.getByRole('heading', { name: 'Training' })).toBeVisible();
});

test('login, logout and wrong password', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();

  await page.getByLabel('Passwort').fill('definitely-wrong');
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('alert')).toContainText('Passwort stimmt nicht');

  await page.getByLabel('Passwort').fill(password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Training' })).toBeVisible();

  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
});

test('opengym settings never show the token', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Einstellungen' }).click();
  await page.getByRole('link', { name: 'openGym', exact: true }).click();
  const section = page.locator('section', { has: page.getByRole('heading', { name: 'openGym' }) });

  await section.getByLabel('Adresse des Servers').fill(MOCK);
  await section.getByLabel('Schlüssel').fill('ogt_' + 'b'.repeat(42));
  await section.getByRole('button', { name: 'Speichern' }).click();
  await expect(section.getByRole('alert')).toContainText('ungültig');

  await section.getByLabel('Schlüssel').fill(TOKEN);
  await section.getByRole('button', { name: 'Speichern' }).click();
  await expect(section.getByRole('status')).toHaveText('Gespeichert.');
  await expect(section.getByRole('note')).toContainText('unverschlüsselt');

  await page.reload();
  await expect(section.getByLabel('Adresse des Servers')).toHaveValue(MOCK);
  await expect(section.getByLabel('Schlüssel')).toHaveValue('');
  expect(await page.content()).not.toContain(TOKEN);
  expect(await page.evaluate(() => JSON.stringify([...document.querySelectorAll('input')].map((i) => i.value)))).not.toContain(TOKEN);

  await section.getByRole('button', { name: 'Verbindung testen' }).click();
  await expect(section.getByRole('status')).toHaveText('Verbindung erfolgreich.');
});

test('a token rejected by openGym does not log the user out', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Einstellungen' }).click();
  await page.getByRole('link', { name: 'openGym', exact: true }).click();
  const section = page.locator('section', { has: page.getByRole('heading', { name: 'openGym' }) });

  await section.getByLabel('Adresse des Servers').fill(MOCK);
  await section.getByLabel('Schlüssel').fill('ogt_' + 'r'.repeat(43));
  await section.getByRole('button', { name: 'Speichern' }).click();
  await expect(section.getByRole('alert')).toContainText('abgelehnt');
  await expect(page.getByRole('heading', { name: 'Einstellungen', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Training', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Training' })).toBeVisible();
});

test('cameras can be added, renamed and removed', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Einstellungen' }).click();
  await page.getByRole('link', { name: 'Kameras', exact: true }).click();
  const section = page.locator('section', { has: page.getByRole('heading', { name: 'Kameras' }) });
  const form = section.locator('form');
  const link = 'rtsps://user:s3cretpw@192.168.1.10:554/stream';

  await form.getByLabel('Name').fill('Rack');
  await form.getByRole('textbox', { name: 'Link' }).fill('http://example.org/stream');
  await form.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(section.getByRole('alert')).toContainText('Link ist ungültig');

  await form.getByRole('textbox', { name: 'Link' }).fill(link);
  await form.getByRole('button', { name: 'Hinzufügen' }).click();
  const item = section.getByRole('listitem');
  await expect(item).toHaveCount(1);
  await expect(item.getByLabel('Name')).toHaveValue('Rack');
  expect(await page.content()).not.toContain('s3cretpw');

  await item.getByRole('button', { name: 'Anzeigen' }).click();
  await expect(item).toContainText(link);
  await item.getByRole('button', { name: 'Verbergen' }).click();
  await expect(item).not.toContainText('s3cretpw');

  await item.getByLabel('Name').fill('Rack links');
  const renamed = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.ok());
  await item.getByRole('button', { name: 'Umbenennen' }).click();
  await renamed;
  await page.reload();
  await expect(section.getByRole('listitem').getByLabel('Name')).toHaveValue('Rack links');

  const reset = page.waitForRequest((r) => r.method() === 'DELETE' && /\/api\/cameras\/[^/]+\/trust$/.test(r.url()));
  await section.getByRole('button', { name: 'Zertifikat zurücksetzen' }).click();
  await reset;

  await section.getByRole('button', { name: 'Entfernen' }).click();
  await expect(section.getByRole('listitem')).toHaveCount(0);
});

test('password change keeps this session', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Einstellungen' }).click();
  const section = page.locator('section', { has: page.getByRole('heading', { name: 'Konto' }) });
  // Ends with the password the shared sign-in helper uses, so training.spec.js can run after this file.
  const next = PASSWORD;

  await section.getByLabel('Aktuelles Passwort').fill('not-the-password');
  await section.getByLabel('Neues Passwort').fill(next);
  await section.getByRole('button', { name: 'Passwort ändern' }).click();
  await expect(section.getByRole('alert')).toContainText('aktuelle Passwort stimmt nicht');

  await section.getByLabel('Aktuelles Passwort').fill(password);
  await section.getByRole('button', { name: 'Passwort ändern' }).click();
  await expect(section.getByRole('status')).toContainText('Passwort geändert');
  password = next;

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Einstellungen', level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Abmelden' }).click();
  await signIn(page);
});

test('about page links the source code and model license', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Einstellungen' }).click();
  await page.getByRole('link', { name: 'Über RepLens' }).click();
  await expect(page.getByRole('link', { name: 'Apache-Lizenz 2.0' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Quellcode' })).toHaveAttribute('href', 'https://github.com/maginator/RepLens');
  const { version } = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../package.json', import.meta.url), 'utf8'));
  await expect(page.getByText(`Version ${version}`)).toBeVisible();
});

test('height belongs to the account, survives reload and can be removed', async ({ page }) => {
  await signIn(page);
  await expect(page.locator('#height')).toHaveCount(0);
  await page.getByRole('link', { name: 'Einstellungen' }).click();
  const height = page.getByLabel('Körpergröße (cm)');
  const save = page.getByRole('button', { name: 'Größe speichern' });
  await height.fill('241');
  await save.click();
  expect(await height.evaluate((input) => input.validity.rangeOverflow)).toBe(true);
  await height.fill('181');
  await save.click();
  await expect(page.getByText('Körpergröße gespeichert.')).toBeVisible();
  await page.reload();
  await expect(height).toHaveValue('181');
  await page.getByRole('link', { name: 'Training', exact: true }).click();
  await page.locator('#settingsToggle').click();
  await expect(page.locator('#settings')).toContainText('181 cm');
  await page.getByRole('link', { name: 'Einstellungen', exact: true }).click();
  await height.fill('');
  await save.click();
  await expect(page.getByText('Körpergröße entfernt.')).toBeVisible();
  await page.reload();
  await expect(height).toHaveValue('');
});

test('the language can be switched to english and back without a reload', async ({ page }) => {
  await signIn(page);
  await page.goto('/#/einstellungen/konto');
  const marker = await page.evaluate(() => (window.__noReload = Math.random()));
  await page.getByLabel('Sprache').selectOption('en');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await page.evaluate(() => window.__noReload)).toBe(marker);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.getByLabel('Language').selectOption('de');
  await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
});

test('a failed language save keeps the language and says so', async ({ page }) => {
  await signIn(page);
  await page.goto('/#/einstellungen/konto');
  await page.route('**/api/preferences/**', (route) =>
    route.request().method() === 'PUT' ? route.fulfill({ status: 500, body: '{}' }) : route.continue(),
  );
  await page.getByLabel('Sprache').selectOption('en');
  await expect(page.getByRole('alert')).toContainText('Sprache');
  await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
  await expect(page.getByLabel('Sprache')).toHaveValue('de');
});
