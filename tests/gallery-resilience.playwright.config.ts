import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './browser',
  testMatch: 'gallery-resilience.spec.ts',
  fullyParallel: false,
  workers: 1,
  use: {
    browserName: 'chromium',
    headless: true,
    baseURL: 'http://127.0.0.1:5183',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'pnpm exec tsx browser/fixtures/gallery-resilience-api.ts',
      url: 'http://127.0.0.1:3183/__test/health',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'pnpm --filter @company/gallery build && pnpm --filter @company/gallery exec next start --hostname 127.0.0.1 --port 5183',
      env: {
        NEXT_PUBLIC_PLATFORM_API_URL: 'http://127.0.0.1:3183',
        NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:5183',
      },
      url: 'http://127.0.0.1:5183/components',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
