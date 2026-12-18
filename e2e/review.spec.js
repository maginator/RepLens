import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { signIn, call, PASSWORD } from './auth.js';

const MOCK = 'http://127.0.0.1:4398';
const TOKEN = 'ogt_' + 'a'.repeat(43);

test.describe.configure({ mode: 'serial' });
test.use({ timezoneId: 'Europe/Berlin' });

// No test may leave an uncaught error in the page.
let pageErrors = [];
test.beforeEach(async ({ page, request }) => {
  pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  expect((await request.post(MOCK + '/__mock/reset')).ok()).toBe(true);
});
test.afterEach(() => expect(pageErrors).toEqual([]));

const writes = async (request) => (await request.get(MOCK + '/__mock/writes')).json();

async function prepare(page, exercise, weight) {
  await signIn(page);
  expect((await call(page, 'PUT', '/api/opengym', { base: MOCK, token: TOKEN })).status).toBe(200);
  // The review dialog reads the openGym destination when the training screen appears.
  await page.reload();
  await expect(page.locator('#exercise')).toBeVisible();
  await page.locator('#exercise').selectOption(exercise);
  if (weight != null) await page.locator('#weight').fill(String(weight));
  await page.getByRole('button', { name: 'Webcam' }).click();
  await expect(page.locator('#status')).toHaveText('Vorschau');
}

// One scripted set with at least one repetition, ended with the space bar.
async function recordSet(page) {
  const before = Number(await page.locator('#setCount').textContent());
  await page.locator('#start').click();
  await expect(page.locator('#status')).toHaveText('Satz läuft', { timeout: 8000 });
  await expect.poll(async () => Number(await page.locator('#total').textContent()), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await page.keyboard.press('Space');
  await expect(page.locator('#status')).toHaveText('Satz beendet');
  await expect(page.locator('#setCount')).toHaveText(String(before + 1));
}

test('review edits, csv and send to mock opengym', async ({ page, request }) => {
  test.setTimeout(90_000);
  await prepare(page, 'curl');
  await recordSet(page);
  await recordSet(page);

  await page.locator('#reviewOpen').click();
  const dialog = page.locator('#review');
  await expect(dialog).toBeVisible();
  await expect(page.locator('#reviewHeading')).toHaveText('Training abschließen');
  await expect(page.locator('#destinationText')).toHaveText('Ziel · 127.0.0.1:4398');
  const rows = dialog.locator('.setLine');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator('strong')).toHaveText('Bizepscurls');
  await expect(page.locator('#reviewTotal')).toHaveText('2 / 2 ausgewählt');

  await rows.nth(0).getByLabel('Wdh.').fill('7');
  await rows.nth(1).getByRole('checkbox').uncheck();
  await expect(rows.nth(1)).toHaveClass(/skip/);
  await expect(rows.nth(1).getByLabel('Wdh.')).toBeDisabled();
  await expect(page.locator('#reviewTotal')).toHaveText('1 / 2 ausgewählt');
  // A free exercise has no planned weight; the empty field blocks sending.
  await expect(page.locator('#saveStatus')).toHaveText('Prüfe die markierten Werte.');
  await expect(page.locator('#sendWorkout')).toBeDisabled();
  await rows.nth(0).getByLabel('kg').fill('12.5');
  await expect(page.locator('#saveStatus')).toHaveText('');
  await expect(page.locator('#sendWorkout')).toBeEnabled();

  await rows.nth(0).getByLabel('Wdh.').fill('0');
  await expect(page.locator('#saveStatus')).toHaveText('Prüfe die markierten Werte.');
  await expect(page.locator('#sendWorkout')).toBeDisabled();
  await rows.nth(0).getByLabel('Wdh.').fill('7');
  await expect(page.locator('#sendWorkout')).toBeEnabled();

  // Edits survive leaving through the dialog's own link to the settings.
  await page.locator('#credentialsText').click();
  await dialog.getByRole('link', { name: 'Einstellungen' }).click();
  await expect(page.getByRole('heading', { name: 'Einstellungen', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Training', exact: true }).click();
  await expect(page.locator('#setCount')).toHaveText('2');
  await page.locator('#reviewOpen').click();
  await expect(dialog).toBeVisible();
  await expect(rows.nth(0).getByLabel('Wdh.')).toHaveValue('7');
  await expect(rows.nth(0).getByLabel('kg')).toHaveValue('12.5');
  await expect(rows.nth(1).getByRole('checkbox')).not.toBeChecked();
  await expect(page.locator('#reviewTotal')).toHaveText('1 / 2 ausgewählt');
  await expect(page.locator('#sendWorkout')).toBeEnabled();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Alle Sätze als CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^RepLens-\d{4}-\d\d-\d\d\.csv$/);
  const lines = (await readFile(await file.path(), 'utf8')).split('\r\n');
  expect(lines.some((line) => line.startsWith('"1";"Bizepscurls"'))).toBe(true);
  expect(lines.some((line) => line.startsWith('"2";"Bizepscurls"'))).toBe(true);

  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/opengym/workout'));
  await page.getByRole('button', { name: 'An openGym senden' }).click();
  const { session } = (await sent).postDataJSON();
  expect(session.tz).toBe('Europe/Berlin');
  expect(session.id).toMatch(/^replens-[a-f0-9-]{36}$/);
  await expect(page.locator('#saveStatus')).toHaveText('Training erfolgreich in openGym gespeichert.');
  await expect(page.locator('#sendWorkout')).toBeHidden();
  await expect(page.locator('#reviewIntro')).toBeHidden();
  await expect(rows.nth(0).getByLabel('Wdh.')).toBeDisabled();

  const received = await writes(request);
  expect(received).toHaveLength(1);
  const workouts = received[0].state.workouts;
  expect(workouts).toHaveLength(1);
  expect(workouts[0].id).toBe(session.id);
  expect(workouts[0].tz).toBe('Europe/Berlin');
  expect(workouts[0].entries).toHaveLength(1);
  expect(workouts[0].entries[0].id).toBe('0416');
  expect(workouts[0].entries[0].sets).toHaveLength(1);
  expect(workouts[0].entries[0].sets[0]).toEqual({ w: 12.5, r: 7, done: true });

  await page.locator('#reviewClose').click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#start')).toHaveText('Training gespeichert');
  await expect(page.locator('#reviewQuick')).toHaveText('Neues Training');

  // A new training gets a new ID and starts without sets.
  await page.locator('#reviewQuick').click();
  await page.locator('#newSession').click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#setCount')).toHaveText('0');
  await expect(page.locator('#start')).toHaveText('Satz starten · 5 s');
});

test('one-sided exercise pairs sides', async ({ page, request }) => {
  test.setTimeout(90_000);
  await prepare(page, 'dbrow');
  await expect(page.locator('#side')).toHaveValue('0');
  await recordSet(page);
  await page.locator('#settingsToggle').click();
  await page.locator('#side').selectOption('1');
  await recordSet(page);

  await page.locator('#reviewOpen').click();
  await expect(page.getByLabel('Seite für Satz 1')).toHaveValue('0');
  await expect(page.getByLabel('Seite für Satz 2')).toHaveValue('1');
  await expect(page.locator('#review .setLine.hasSide')).toHaveCount(2);

  // Without a side the set cannot be sent.
  await page.getByLabel('Seite für Satz 2').selectOption('');
  await expect(page.locator('#saveStatus')).toHaveText('Bitte wähle für den einseitigen Satz links oder rechts.');
  await expect(page.locator('#sendWorkout')).toBeDisabled();
  await page.getByLabel('Seite für Satz 2').selectOption('1');

  await page.getByRole('button', { name: 'An openGym senden' }).click();
  await expect(page.locator('#saveStatus')).toHaveText('Training erfolgreich in openGym gespeichert.');

  const received = await writes(request);
  expect(received).toHaveLength(1);
  const [workout] = received[0].state.workouts;
  expect(workout.entries).toHaveLength(1);
  expect(workout.entries[0].id).toBe('0292');
  expect(workout.entries[0].target.side).toBe(true);
  expect(workout.entries[0].sets).toHaveLength(1);
  const { L, R } = workout.entries[0].sets[0].sides;
  expect([L.done, R.done]).toEqual([true, true]);
  expect(L.r).toBeGreaterThanOrEqual(1);
  expect(R.r).toBeGreaterThanOrEqual(1);
});

test('expired session keeps sets', async ({ page, context, request }) => {
  test.setTimeout(90_000);
  await prepare(page, 'curl', 10);
  await recordSet(page);
  await recordSet(page);

  await context.clearCookies();
  await page.locator('#reviewOpen').click();
  await page.getByRole('button', { name: 'An openGym senden' }).click();

  const login = page.locator('#relogin');
  await expect(login).toBeVisible();
  await expect(login.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  // The training stays behind the dialog with its sets, the route does not change.
  expect(new URL(page.url()).hash).toBe('');
  await expect(page.locator('#setCount')).toHaveText('2');
  await expect(page.locator('#review .setLine')).toHaveCount(2);
  expect(await writes(request)).toHaveLength(0);

  await login.getByLabel('Passwort').fill(PASSWORD);
  await login.getByRole('button', { name: 'Anmelden' }).click();
  await expect(login).toBeHidden();
  await expect(page.locator('#review')).toBeVisible();
  await expect(page.locator('#setCount')).toHaveText('2');

  await page.getByRole('button', { name: 'An openGym senden' }).click();
  await expect(page.locator('#saveStatus')).toHaveText('Training erfolgreich in openGym gespeichert.');
  const received = await writes(request);
  expect(received).toHaveLength(1);
  expect(received[0].state.workouts).toHaveLength(1);
  expect(received[0].state.workouts[0].entries[0].sets).toHaveLength(2);
});
