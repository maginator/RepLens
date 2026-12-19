import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { exercises } from '../shared/exercises.js';
import { setLanguage, t } from '../shared/i18n.js';
import { PASSWORD, call } from './auth.js';

// Runs in an en-US browser after the German specs. Expected texts come from the English catalog.
setLanguage('en');

// The account language as shared/preferences.js stores it.
const LANGUAGE = '/api/preferences/' + encodeURIComponent('replens.1.' + JSON.stringify(['language']));
const GERMAN = /[äöüÄÖÜß]/;

test.describe.configure({ mode: 'serial' });

let pageErrors = [];
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
});
test.afterEach(() => expect(pageErrors).toEqual([]));

// The German specs leave German as the account language; put it back to "no choice" at the end.
test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  await call(page, 'DELETE', LANGUAGE);
  await page.close();
});

// Signs in with the English screens and makes English the account language.
async function signIn(page) {
  await page.goto('/');
  const session = await (await page.request.get('/api/session')).json();
  if (!session.authenticated) {
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
  }
  await expect(page.locator('#exercise')).toBeVisible();
  expect((await call(page, 'PUT', LANGUAGE, { value: 'en' })).status).toBe(200);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
}

async function recordSet(page) {
  test.setTimeout(60_000);
  await page.locator('#exercise').selectOption('curl');
  await page.getByRole('button', { name: 'Webcam' }).click();
  await expect(page.locator('#status')).toHaveText('Preview');
  await page.locator('#start').click();
  await expect(page.locator('#status')).toHaveText('Set running', { timeout: 8000 });
  await page.waitForTimeout(8000);
  await page.keyboard.press('Space');
  await expect(page.locator('#status')).toHaveText('Set finished');
}

test('sign-in screen is English', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'en-US' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await page.locator('body').innerText()).not.toMatch(GERMAN);
  await context.close();
});

test('all 20 exercises show english texts', async ({ page }) => {
  await signIn(page);
  const values = await page.locator('#exercise option').evaluateAll((options) => options.map((o) => o.value));
  expect(new Set(values)).toEqual(new Set(Object.keys(exercises)));
  for (const id of values) {
    await page.locator('#exercise').selectOption(id);
    await expect(page.locator('#title')).toHaveText(exercises[id].name);
    await page.getByRole('button', { name: 'Help' }).click();
    await expect(page.locator('#guide')).toHaveText(exercises[id].guide);
    expect(await page.locator('dialog[open]').innerText()).not.toMatch(GERMAN);
    await page.keyboard.press('Escape');
    await expect(page.locator('#first')).toHaveText(exercises[id].first);
    await expect(page.locator('#second')).toHaveText(exercises[id].second);
    expect(await page.locator('body').innerText()).not.toMatch(GERMAN);
  }
});

test('a scripted set reports decimals with a point', async ({ page }) => {
  await signIn(page);
  await recordSet(page);
  await expect(page.locator('#report h2')).toHaveText('Evaluation');
  await expect(page.locator('#tbody')).toContainText(/\d\.\d s/);
  await expect(page.locator('#sets')).toHaveText('#1 · ' + exercises.curl.name + ' · left');
  expect(await page.locator('body').innerText()).not.toMatch(GERMAN);
});

test('review and csv in english', async ({ page }) => {
  await signIn(page);
  await recordSet(page);
  await page.locator('#reviewOpen').click();
  const dialog = page.locator('#review');
  await expect(dialog.getByRole('heading', { name: 'Finish workout' })).toBeVisible();
  await expect(page.locator('#reviewTotal')).toHaveText('1 / 1 selected');
  expect(await dialog.innerText()).not.toMatch(GERMAN);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'All sets as CSV' }).click();
  const text = await readFile(await (await download).path(), 'utf8');
  const [head, row] = text.replace(/^\uFEFF/, '').split('\r\n');
  expect(head.split(',')[0]).toBe('"' + t('csv.head.set') + '"');
  expect(head).toContain('"' + t('csv.head.exercise') + '"');
  expect(row.startsWith('"1","' + exercises.curl.name + '"')).toBe(true);
});

test('draft survives a language switch', async ({ page }) => {
  await signIn(page);
  await recordSet(page);
  const label = await page.locator('#sets').textContent();
  await expect(page.locator('#setCount')).toHaveText('1');
  await expect(page.locator('#draftStatus')).toHaveText('Draft saved');

  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('link', { name: 'Account' }).click();
  await page.getByLabel('Language').selectOption('de');
  await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
  await page.getByRole('link', { name: 'Training', exact: true }).click();

  await expect(page.locator('#draftStatus')).toHaveText('Entwurf gespeichert');
  await expect(page.locator('#setCount')).toHaveText('1');
  await expect(page.locator('#sets')).toHaveText(label);
});
