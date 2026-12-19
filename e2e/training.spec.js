import { test, expect } from '@playwright/test';
import { exercises } from '../shared/exercises.js';
import { signIn, call } from './auth.js';
import { setLanguage } from '../shared/i18n.js';

// The German specs read expected texts from the German catalog.
setLanguage('de');

const MOCK = 'http://127.0.0.1:4398';
const TOKEN = 'ogt_' + 'a'.repeat(43);

test.describe.configure({ mode: 'serial' });

// No test may leave an uncaught error in the page.
let pageErrors = [];
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
});
test.afterEach(() => expect(pageErrors).toEqual([]));

const preferences = async (page) => (await page.request.get('/api/preferences')).json();

async function importRoutine(page) {
  await page.getByRole('link', { name: 'Trainingsplan' }).click();
  await page.locator('#gymOpen').click();
  await page.getByRole('button', { name: 'Routinen abrufen' }).click();
  await expect(page.locator('#gymStatus')).toHaveText('1 Routinen geladen.');
  await page.locator('#gymRoutine').selectOption({ label: 'Mock Oberkörper' });
  await page.getByRole('button', { name: 'Plan übernehmen' }).click();
  await expect(page.locator('#planTitle')).toHaveText('Mock Oberkörper');
}

test('all 20 exercises show their texts', async ({ page }) => {
  await signIn(page);
  const values = await page.locator('#exercise option').evaluateAll((options) => options.map((o) => o.value));
  expect(values).toHaveLength(20);
  expect(new Set(values)).toEqual(new Set(Object.keys(exercises)));
  for (const id of values) {
    await page.locator('#exercise').selectOption(id);
    await expect(page.locator('#title')).not.toBeEmpty();
    await page.getByRole('button', { name: 'Hilfe' }).click();
    await expect(page.locator('#guide')).not.toBeEmpty();
    await page.keyboard.press('Escape');
    await expect(page.locator('#first')).toHaveText(exercises[id].first);
    await expect(page.locator('#second')).toHaveText(exercises[id].second);
  }
});

test('a scripted webcam set counts repetitions', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await signIn(page);
  await page.locator('#exercise').selectOption('curl');
  await page.getByRole('button', { name: 'Webcam' }).click();
  await expect(page.locator('#status')).toHaveText('Vorschau');

  await page.locator('#start').click();
  await expect(page.locator('#status')).toHaveText('Start in 5 Sekunden');
  await expect(page.locator('#status')).toHaveText('Satz läuft', { timeout: 8000 });
  await page.waitForTimeout(8000);
  await page.keyboard.press('Space');

  await expect(page.locator('#status')).toHaveText('Satz beendet');
  expect(Number(await page.locator('#total').textContent())).toBeGreaterThanOrEqual(2);
  await expect(page.locator('#rest')).toBeVisible();
  const rest = await page.locator('#restClock').textContent();
  await expect(page.locator('#restClock')).not.toHaveText(rest, { timeout: 3000 });
  await expect(page.locator('#report')).toBeVisible();
  await expect(page.locator('#result')).toContainText('Wdh.');
  await expect(page.locator('#sets')).toHaveText('#1 · Bizepscurls · links');
  expect(errors).toEqual([]);
});

test('a running set is recorded when the training screen is left', async ({ page }) => {
  test.setTimeout(60_000);
  await signIn(page);
  await page.locator('#exercise').selectOption('curl');
  await page.getByRole('button', { name: 'Webcam' }).click();
  await expect(page.locator('#status')).toHaveText('Vorschau');
  await expect(page.locator('#setCount')).toHaveText('0');

  await page.locator('#start').click();
  await expect(page.locator('#status')).toHaveText('Satz läuft', { timeout: 8000 });
  await expect.poll(async () => Number(await page.locator('#total').textContent()), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);

  await page.getByRole('link', { name: 'Einstellungen' }).click();
  await expect(page.getByRole('heading', { name: 'Einstellungen', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Training', exact: true }).click();
  await expect(page.locator('#exercise')).toBeVisible();

  await expect(page.locator('#setCount')).toHaveText('1');
  await expect(page.locator('#reviewOpen')).toBeEnabled();
  await expect(page.locator('#reviewQuick')).toBeVisible();
});

test('focus mode and escape', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Webcam' }).click();
  await expect(page.locator('#focus')).toBeVisible();

  await page.locator('#focus').click();
  await expect(page.locator('body')).toHaveClass(/focusMode/);
  await expect(page.locator('#focus')).toHaveText('Zurück');
  await expect(page.locator('main > header')).toBeHidden();
  await expect(page.locator('#planbox')).toBeHidden();

  await page.keyboard.press('Escape');
  await expect(page.locator('body')).not.toHaveClass(/focusMode/);
  await expect(page.locator('#focus')).toHaveText('Fokus');
  await expect(page.locator('#focus')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('main > header')).toBeVisible();
});

test('a stored ip camera is picked in the dialog and keeps its format', async ({ page }) => {
  test.setTimeout(60_000);
  await signIn(page);
  const created = await call(page, 'POST', '/api/cameras', { name: 'Rack', link: 'rtsp://10.255.255.254:554/stream' });
  expect(created.status).toBe(201);
  const { id } = created.body;

  await page.getByRole('button', { name: 'IP-Kamera', exact: true }).click();
  await expect(page.locator('#pairCamera')).toHaveValue(id);
  await expect(page.locator('#pairCamera option')).toHaveText(['Rack']);
  await expect(page.locator('#pairManage')).toHaveAttribute('href', '#/einstellungen/kameras');
  const stream = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/cameras/' + id + '/stream'));
  await page.getByRole('button', { name: 'Stream verbinden' }).click();
  await stream;
  // No camera answers on this address, so the stream ends with a message.
  await expect(page.locator('#message')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#status')).toHaveText('Bereit');

  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().endsWith('/api/cameras/' + id) && r.ok());
  await page.locator('#settingsToggle').click();
  await page.locator('#format').selectOption('left');
  expect((await saved).request().postDataJSON()).toEqual({ frame: 'left' });
  const cameras = await (await page.request.get('/api/cameras')).json();
  expect(cameras.find((c) => c.id === id).frame).toBe('left');
  expect((await call(page, 'DELETE', '/api/cameras/' + id)).status).toBe(200);
});

test('mapping and calibration persist on the server', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page);
  expect((await call(page, 'PUT', '/api/opengym', { base: MOCK, token: TOKEN })).status).toBe(200);
  await importRoutine(page);

  const picker = page.getByLabel('Bewegungsprofil für Spezialübung');
  await expect(picker).toHaveValue('');
  const mapped = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/preferences/') && r.ok());
  await picker.selectOption('squat');
  await mapped;

  // A newly mapped slot becomes the selected exercise.
  await expect(page.locator('#exercise')).toHaveValue('slot-1');

  // Personal profile of the routine's curl slot, measured from three scripted repetitions.
  await page.getByRole('link', { name: 'Training', exact: true }).click();
  await page.locator('#exercise').selectOption('slot-0');
  await page.getByRole('button', { name: 'Webcam' }).click();
  await expect(page.locator('#status')).toHaveText('Vorschau');
  await page.locator('#tune').click();
  await page.locator('#learn').click();
  await expect(page.locator('#status')).toHaveText('Profil messen');
  await expect(page.locator('#personalHeading')).toHaveText('Messung prüfen', { timeout: 40_000 });
  const calibrated = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/preferences/') && r.ok());
  await page.locator('#acceptPersonal').click();
  await calibrated;
  await expect(page.locator('#tune')).toContainText('Persönliches Profil');

  await page.reload();
  await expect(page.locator('#exercise')).toBeVisible();
  await importRoutine(page);
  await expect(page.getByLabel('Bewegungsprofil für Spezialübung')).toHaveValue('squat');
  await page.getByRole('link', { name: 'Training', exact: true }).click();
  await page.locator('#exercise').selectOption('slot-0');
  await expect(page.locator('#tune')).toContainText('Persönliches Profil');

  const keys = Object.entries(await preferences(page));
  expect(keys.some(([key, value]) => key.startsWith('replens.1.["mapping",') && key.includes('"9001"') && value === 'squat')).toBe(true);
  expect(keys.some(([key]) => key.startsWith('replens.1.["calibration",') && key.includes('"0416","curl"'))).toBe(true);
});

test('legacy browser preferences are imported once', async ({ page }) => {
  const legacy = 'satzwerk.1.' + JSON.stringify(['mapping', 'legacy-scope', '0001', false]);
  const current = 'replens.1.' + JSON.stringify(['mapping', 'legacy-scope', '0002', false]);
  await page.addInitScript(
    ([legacy, current]) => {
      if (sessionStorage.getItem('seeded')) return;
      localStorage.setItem(legacy, JSON.stringify('curl'));
      localStorage.setItem(current, JSON.stringify('row'));
      sessionStorage.setItem('seeded', '1');
    },
    [legacy, current],
  );
  await signIn(page);

  const imported = 'replens.1.' + legacy.slice('satzwerk.1.'.length);
  await expect.poll(async () => (await preferences(page))[imported]).toBe('curl');
  expect((await preferences(page))[current]).toBe('row');
  expect(await page.evaluate((keys) => keys.map((key) => localStorage.getItem(key)), [legacy, current])).toEqual([null, null]);

  const imports = [];
  page.on('request', (r) => r.url().includes('/api/preferences/import') && imports.push(r));
  await page.reload();
  await expect(page.locator('#exercise')).toBeVisible();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).length)).toBe(0);
  expect(imports).toHaveLength(0);
});

test('failed mapping writes identify the server', async ({ page }) => {
  await signIn(page);
  await call(page, 'PUT', '/api/opengym', { base: MOCK, token: TOKEN });
  await importRoutine(page);
  await page.route('**/api/preferences/*', (r) => r.abort());
  const picker = page.getByLabel('Bewegungsprofil für Spezialübung');
  await picker.selectOption((await picker.inputValue()) === 'curl' ? 'push' : 'curl');
  await expect(page.locator('#message')).toContainText('Server');
});

test('plan, help and settings share a responsive navigation', async ({ page }) => {
  await signIn(page);
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const checkWidth = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const current = page.locator('header [aria-current=page]');
    await expect(current).toHaveText('Training');
    await checkWidth();
    await page.getByRole('button', { name: 'Hilfe' }).click();
    await expect(page.getByRole('dialog', { name: 'Hilfe' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'Trainingsplan' }).click();
    await expect(current).toHaveText('Trainingsplan');
    await expect(page.locator('#routine li')).toHaveCount(8);
    await checkWidth();
    await page.locator('#routine li button').nth(2).click();
    await expect(page.locator('#exercise')).toBeVisible();
    await expect(page.locator('#exercise')).toHaveValue('dbrow');
    await page.getByRole('link', { name: 'Einstellungen', exact: true }).click();
    await expect(current).toHaveText('Einstellungen');
    for (const name of ['Konto', 'Kameras', 'openGym', 'Über RepLens']) {
      await page.getByRole('link', { name, exact: true }).click();
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
      await checkWidth();
    }
    await page.getByRole('link', { name: 'Training', exact: true }).click();
  }
});

test('the plan keeps the camera connected without starting a set in the background', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Webcam' }).click();
  await expect(page.locator('#status')).toHaveText('Vorschau');
  await page.getByRole('link', { name: 'Trainingsplan' }).click();
  await expect(page.getByText('Kamera aktiv', { exact: false })).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.locator('#status')).toHaveText('Vorschau');
  await page.locator('#next').click();
  await expect(page.locator('#status')).toBeVisible();
  await expect(page.locator('#start')).toBeEnabled();
  await page.getByRole('link', { name: 'Trainingsplan' }).click();
  await page.locator('#planbox').getByRole('button', { name: 'Kamera aus' }).click();
  await page.getByRole('link', { name: 'Training', exact: true }).click();
  await expect(page.locator('#status')).toHaveText('Bereit');
});
