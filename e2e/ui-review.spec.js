import { test, expect } from '@playwright/test';
import { signIn } from './auth.js';

test('unsaved height survives a language change and is not saved implicitly', async ({ page }) => {
  await signIn(page);
  await page.goto('/#/einstellungen/konto');
  const input = page.locator('#height');
  await input.fill('181');
  await page.getByLabel('Sprache').selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect.soft(input).toHaveValue('181', { timeout: 5000 });
  await page.getByLabel('Language').selectOption('de');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect.soft(input).toHaveValue('181', { timeout: 5000 });
  await page.reload();
  await expect(input).toHaveValue('');
});

test('plan offers compact automatic profiles and an open picker for unknown exercises', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const routine = { id: 'day', name: 'Saturday', ex: [
    { id: '0292', name: 'My row', sets: 2, repsMin: 16, reps: 24, side: true, weight: 5.5 },
    { id: '00000', name: 'Special', sets: 2, reps: 8 },
  ] };
  await page.route('**/api/opengym/plans', route => route.fulfill({ json: {scope: 'test', unit: 'kg', routines: [routine]} }));
  await page.goto('/#/plan');
  await page.click('#gymOpen');
  await page.click('#gymFetch');
  await page.locator('#gymRoutine').selectOption('0');
  await page.locator('#gymApply').click();
  await expect(page.getByLabel('Bewegungsprofil für Special')).toBeVisible();
  const row = page.locator('#routine li').first();
  await expect(row.locator('select')).toBeHidden({ timeout: 5000 });
  const edit = row.getByRole('button', { name: /Ändern/ });
  // Leave the button on a single line even beside a long translated profile.
  expect(await edit.evaluate(button => {
    const range = document.createRange();
    range.selectNodeContents(button);
    return range.getClientRects().length;
  })).toBe(1);
  await edit.click();
  await expect(row.locator('select')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.goto('/#/einstellungen/konto');
  await page.getByLabel('Sprache').selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.goto('/#/plan');
  await expect(row).toContainText('8–12 per side · 5.5 kg');
  await row.locator('.exercise').click();
  await expect(page.locator('#target')).toContainText('8–12 per side · 5.5 kg');
  await page.goto('/#/einstellungen/konto');
  await page.getByLabel('Language').selectOption('de');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
});

test('offline review offers CSV and a direct connection link instead of sending', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/opengym', route => route.fulfill({ json: { configured: false } }));
  await signIn(page);
  await page.locator('#webcam').click();
  await page.locator('#start').click();
  await expect(page.locator('#status')).toHaveText('Satz läuft', { timeout: 9000 });
  await page.locator('#start').click();
  await page.locator('#reviewOpen').click();
  await expect(page.locator('#saveCsv')).toBeVisible();
  await expect(page.locator('#sendWorkout')).toBeHidden({ timeout: 5000 });
  const connect = page.getByRole('link', { name: 'openGym verbinden' });
  await expect(connect).toBeVisible();
  expect(await page.locator('#review').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await connect.click();
  await expect(page.getByRole('heading', { name: 'openGym', level: 2 })).toBeVisible();
  await expect(page.locator('#setCount')).toHaveText('1');
});
