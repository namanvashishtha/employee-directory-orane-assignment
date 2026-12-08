import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests drive the real stack (browser -> Vite -> Express -> PostgreSQL).
 * By default they start `npm run dev` (database must be migrated and seeded).
 * Point E2E_BASE_URL at another deployment, e.g. http://localhost:8080 for Docker.
 * Set PLAYWRIGHT_CHANNEL=chrome to use an installed Chrome instead of `npx playwright install chromium`.
 */
const externalBaseUrl = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: externalBaseUrl ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: process.env.PLAYWRIGHT_CHANNEL },
    },
  ],
  webServer: externalBaseUrl
    ? undefined
    : {
        command: 'npm run dev',
        url: 'http://localhost:5173',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
