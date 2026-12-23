import { defineConfig } from '@playwright/test';
import process from 'node:process';

const url = 'http://localhost:4317/';

// These tests run the production build in the installed Chrome, with the real Monaco and workers.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 20_000,
  expect: { timeout: 4_000 },
  use: {
    // No `devices` preset: it announces Windows, and Monaco then ignores the Mac shortcuts.
    channel: 'chrome',
    baseURL: url,
    permissions: ['clipboard-read', 'clipboard-write'],
    trace: 'retain-on-failure',
  },
  webServer: {
    // The CI builds before the tests, and then deploys the tested files
    command: `${process.env.CI ? '' : 'npm run build && '}npm run preview -- --port 4317 --strictPort`,
    url,
    reuseExistingServer: false,
  },
});
