import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against a real seeded stack (web + API + worker +
 * PostgreSQL + Redis). Point PLAYWRIGHT_BASE_URL at any origin serving the
 * app — the dev Compose origin (http://localhost:3000) or a `next dev`
 * server — and the demo seed must be present. Authentication happens once
 * in the setup project and is reused via storageState, which also keeps
 * the suite inside the API auth rate limits.
 */
const storageState = 'e2e/.auth/user.json';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 15_000,
  },
  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'chromium',
      dependencies: ['setup'],
      testIgnore: /auth\.setup\.ts/,
      use: { ...devices['Desktop Chrome'], storageState },
    },
  ],
});
