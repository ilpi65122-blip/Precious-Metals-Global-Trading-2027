import { defineConfig } from '@playwright/test';

// T21 accessibility (npm run test:a11y). Runs a fresh in-memory PGlite demo on port 3100.
// One-time browser download (optional, not part of npm install): npx playwright install chromium
export default defineConfig({
  testDir: 'tests/a11y',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3100',
    // Optional: use a browser already on the computer instead of the Playwright download.
    ...(process.env.PMGT_CHROMIUM_PATH ? { launchOptions: { executablePath: process.env.PMGT_CHROMIUM_PATH } } : {}),
  },
  webServer: {
    command: 'npx tsx src/cli/test-server.ts',
    url: 'http://127.0.0.1:3100/',
    reuseExistingServer: false,
    env: { PORT: '3100' },
    timeout: 60_000,
  },
});
