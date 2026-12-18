import { expect } from '@playwright/test';

export const SETUP_CODE = 'TEST-2345';
// The password every spec signs in with. settings.spec.js changes its first password to this one,
// so a spec that runs after it and a spec that runs alone on a fresh server use the same value.
export const PASSWORD = 'second-password-2';

// Signs in on a server with or without an account: sets it up if needed, otherwise logs in.
export async function signIn(page) {
  const session = await (await page.request.get('/api/session')).json();
  await page.goto('/');
  if (session.setup) {
    await page.getByLabel('Einrichtungscode').fill(SETUP_CODE);
    await page.getByLabel('Passwort').fill(PASSWORD);
    await page.getByRole('button', { name: 'Einrichten' }).click();
  } else if (!session.authenticated) {
    await page.getByLabel('Passwort').fill(PASSWORD);
    await page.getByRole('button', { name: 'Anmelden' }).click();
  }
  await expect(page.locator('#exercise')).toBeVisible();
}

// A state-changing API call from the page, so the browser sends the matching Origin.
export function call(page, method, path, body) {
  return page.evaluate(
    async ([method, path, body]) => {
      const response = await fetch(path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      });
      return { status: response.status, body: await response.json().catch(() => null) };
    },
    [method, path, body],
  );
}
