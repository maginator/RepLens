import { test, expect } from '@playwright/test';
import { signIn, call } from './auth.js';

const connect = (page) =>
  call(page, 'PUT', '/api/opengym', {
    base: 'http://127.0.0.1:4398',
    token: 'ogt_' + 'b'.repeat(43),
  });

test('retry session startup, show logout failure', async ({ page }) => {
  await page.route('**/api/session', (r) => r.abort(), { times: 1 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Erneut versuchen' }).click({ timeout: 3000 });
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await signIn(page);
  await page.route('**/api/logout', (r) => r.abort(), { times: 1 });
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Abmeldung' })).toBeVisible();
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
});

test('plan, report, edits and target survive navigation and draft recovery', async ({ page, context, request }) => {
  test.setTimeout(50000);
  await signIn(page);
  await connect(page);
  await page.getByRole('link', { name: 'Trainingsplan' }).click();
  await page.click('#gymOpen');
  await page.click('#gymFetch');
  await page.locator('#gymRoutine').selectOption({ label: 'Mock Oberkörper' });
  await page.click('#gymApply');
  await page.getByRole('link', { name: 'Training', exact: true }).click();
  await page.getByRole('button', { name: 'Webcam' }).click();
  await page.click('#start');
  await expect
    .poll(async () => Number(await page.locator('#total').innerText()), { timeout: 12000 })
    .toBeGreaterThan(0);
  await page.click('#start');
  await page.getByRole('link', { name: 'Einstellungen', exact: true }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Einstellungen');
  await page.getByRole('link', { name: 'Training', exact: true }).click();
  await expect(page.locator('#sessionName')).toHaveText('Mock Oberkörper');
  await expect(page.locator('#exercise')).toHaveValue('slot-0');
  await expect(page.locator('#weight')).toHaveValue('10');
  await expect(page.locator('#report')).toBeVisible();
  await page.click('#reviewOpen');
  const saved = page.waitForResponse(
    (r) =>
      r.request().method() === 'PUT' &&
      r.url().includes('/api/drafts/') &&
      r.ok() &&
      r.request().postDataJSON().draft.sets[0].weight === 12,
  );
  await page.locator('#setRows').getByLabel('kg').fill('12');
  const id = (await saved).url().split('/').pop();
  await page.reload();
  await page
    .locator('[data-draft="' + id + '"]')
    .getByRole('button', { name: 'Fortsetzen' })
    .click();
  await expect(page.locator('#sessionName')).toHaveText('Mock Oberkörper');
  await expect(page.locator('#setCount')).toHaveText('1');
  await expect(page.locator('#report')).toBeVisible();
  await page.click('#reviewOpen');
  await expect(page.locator('#setRows').getByLabel('kg')).toHaveValue('12');
  await expect(page.locator('#sendWorkout')).toBeEnabled();
  const other = await context.newPage();
  await other.goto('/');
  await connect(other);
  const writes = async () => (await (await request.get('http://127.0.0.1:4398/__mock/writes')).json()).length;
  const before = await writes();
  await page.click('#sendWorkout');
  await expect(page.locator('#confirmTarget')).toBeVisible();
  expect(await writes()).toBe(before);
  await page.click('#confirmTarget');
  await page.click('#sendWorkout');
  await expect(page.locator('#saveStatus')).toContainText('erfolgreich');
  expect(await writes()).toBe(before + 1);
  expect((await page.request.get('/api/drafts/' + id)).status()).toBe(404);
});

test('draft write can be retried, then explicitly discarded without sending', async ({ page }) => {
  test.setTimeout(35000);
  await signIn(page);
  await page.route('**/api/drafts/*', (route) => route.abort(), { times: 1 });
  await page.getByRole('button', { name: 'Webcam' }).click();
  await page.click('#start');
  await expect(page.locator('#status')).toHaveText('Satz läuft', { timeout: 9000 });
  await page.click('#start');
  await expect(page.getByText('Entwurf nicht gespeichert.', { exact: false })).toBeVisible();
  const saved = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().includes('/api/drafts/') && r.ok(),
  );
  await page.getByRole('button', { name: 'Erneut speichern' }).click();
  const path = (await saved).url();
  await page.reload();
  const id = path.split('/').pop();
  const draft = page.locator('[data-draft="' + id + '"]');
  page.once('dialog', (d) => d.accept());
  await draft.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(draft).toHaveCount(0);
  expect((await page.request.get(path)).status()).toBe(404);
});
