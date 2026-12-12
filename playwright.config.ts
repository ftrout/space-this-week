import { defineConfig, devices } from '@playwright/test';

const PORT = 8788;

// Smoke tests run against the real Worker (wrangler dev) serving the built
// site, with the local KV seeded from recorded fixtures. No live APIs.
export default defineConfig({
  testDir: 'test/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'en-US',
    timezoneId: 'America/New_York',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npm run e2e:serve',
    url: `http://127.0.0.1:${PORT}/api/summary`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
