// Writes docs/screenshots/<lang>/{training,plan,review,settings}.png for every complete language.
// Builds and uses the e2e interface (scripted pose instead of the model) on a fresh server with its own data
// directory and Chromium's fake camera. Training uses an illustrated camera frame.
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { illustrateSquat } from './squat-illustration.js';
import { COMPLETE } from '../scripts/i18n-check.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4389;
const BASE = `http://127.0.0.1:${PORT}`;
const SETUP_CODE = 'SHOT-2345';
const PASSWORD = 'screenshot-password';
const VIEWPORT = { width: 1280, height: 850 };
// The date shown on the training screen.
const DAY = new Date('2026-12-14T18:30:00');

// Always build: a dist/e2e left behind by `npm run e2e` may show an older interface.
const build = spawnSync('npm', ['run', 'build:e2e'], { cwd: ROOT, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

const data = await mkdtemp(join(tmpdir(), 'replens-screenshots-'));
const server = spawn(process.execPath, ['e2e/serve.mjs'], {
  cwd: ROOT,
  env: { ...process.env, REPLENS_DATA: data, REPLENS_SETUP_CODE: SETUP_CODE, REPLENS_HOST: '127.0.0.1', REPLENS_PORT: String(PORT) },
  stdio: 'ignore',
});

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(BASE + '/api/health')).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('The screenshot server did not start.');
}

const blur = (page) => page.evaluate(() => document.activeElement?.blur());
const mode = (page, value, timeout = 15_000) =>
  page.waitForFunction((v) => document.body.dataset.mode === v, value, { timeout });

async function signIn(page) {
  await page.goto(BASE + '/');
  const session = await (await page.request.get(BASE + '/api/session')).json();
  if (session.setup) {
    await page.locator('input[autocomplete="off"]').fill(SETUP_CODE);
    await page.locator('input[type="password"]').fill(PASSWORD);
  } else {
    await page.locator('input[type="password"]').fill(PASSWORD);
  }
  await page.locator('button.primary').click();
  await page.locator('#exercise').waitFor();
}

async function recordSet(page, seconds) {
  await page.locator('#start').click();
  await mode(page, 'run');
  await page.waitForTimeout(seconds * 1000);
}

async function capture(browser, code) {
  const out = join(ROOT, 'docs/screenshots', code);
  await mkdir(out, { recursive: true });
  const context = await browser.newContext({ locale: code, viewport: VIEWPORT, deviceScaleFactor: 2, timezoneId: 'Europe/Berlin' });
  const page = await context.newPage();
  await page.clock.setFixedTime(DAY);
  await page.addInitScript(() => {
    // Hide the fake camera's test chart and transient notices.
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = '#screen video { visibility: hidden !important; } #message { display: none !important; }';
      document.head.append(style);
    });
  });
  await signIn(page);

  // The first exercise of the default plan, so the plan shows progress and the sets carry its weight.
  await page.goto(BASE + '/#/plan');
  await page.locator('#next').click();
  await page.locator('#webcam').click();
  await mode(page, 'preview');
  await recordSet(page, 20.5);
  await page.keyboard.press('Space');
  await mode(page, 'done');
  await recordSet(page, 6.6);
  await page.evaluate(() => { window.__replensScreenshot = {}; });
  await page.waitForFunction(() => window.__replensScreenshot.points);
  await page.evaluate(illustrateSquat);
  await page.waitForTimeout(250);
  await page.mouse.move(0, 0);
  await blur(page);
  // Starting a set scrolls the camera into view; the image shows the page from the top.
  await page.evaluate(() => window.scrollTo(0, 0));
  const screen = await page.locator('#screen').boundingBox();
  await page.screenshot({ path: join(out, 'training.png'), fullPage: true,
    clip: { x: 0, y: 0, width: VIEWPORT.width, height: Math.ceil(screen.y + screen.height + 16) } });
  await page.evaluate(() => { delete window.__replensScreenshot; });
  await page.waitForTimeout(14_000);
  await page.keyboard.press('Space');
  await mode(page, 'done');

  await page.goto(BASE + '/#/plan');
  await page.locator('#planbox').waitFor();
  await blur(page);
  const plan = await page.locator('#planbox').boundingBox();
  const second = await page.locator('#routine li').nth(1).boundingBox();
  await page.screenshot({ path: join(out, 'plan.png'),
    clip: { x: plan.x - 16, y: plan.y - 16, width: plan.width + 32, height: Math.ceil(second.y + second.height - plan.y + 20) } });

  await page.goto(BASE + '/#/');
  await page.locator('#reviewOpen').click();
  await page.locator('#reviewHeading').waitFor();
  await blur(page);
  await page.waitForTimeout(300);
  await page.locator('#review').screenshot({ path: join(out, 'review.png') });
  await page.keyboard.press('Escape');

  await page.goto(BASE + '/#/einstellungen/konto');
  await page.locator('#height').waitFor();
  await blur(page);
  await page.locator('.pageShell').screenshot({ path: join(out, 'settings.png') });
  await context.close();
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  for (const code of COMPLETE) {
    await capture(browser, code);
    console.log(`docs/screenshots/${code}: training, plan, review, settings`);
  }
} finally {
  await browser?.close();
  server.kill();
  await rm(data, { recursive: true, force: true });
}
