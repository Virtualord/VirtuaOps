import { expect, test } from '@playwright/test';

const DEMO_EMAIL = process.env.E2E_EMAIL ?? 'demo@virtuaops.ai';
const DEMO_PASSWORD = process.env.E2E_PASSWORD ?? 'VirtuaOps!2026';

/** Authenticates once and persists cookies for the chromium project. */
test('authenticate demo user', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Work email', { exact: true }).fill(DEMO_EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await page.context().storageState({ path: 'e2e/.auth/user.json' });
});
