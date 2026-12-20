import { defineConfig, devices } from '@playwright/test';

const browser = process.env.E2E_BROWSER;
if (browser !== 'chromium' && browser !== 'firefox') {
  throw new Error('Select exactly one E2E_BROWSER (chromium or firefox) and prepare a fresh isolated fixture before each invocation.');
}
const channel = process.env.E2E_CHROMIUM_CHANNEL;
if (channel && (browser !== 'chromium' || channel !== 'chrome')) {
  throw new Error('E2E_CHROMIUM_CHANNEL=chrome is supported only with E2E_BROWSER=chromium.');
}

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }], ['junit', { outputFile: 'test-results/e2e-junit.xml' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:18081',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [browser === 'chromium'
    ? { name: 'chromium', use: { ...devices['Desktop Chrome'], ...(channel ? { channel } : {}) } }
    : { name: 'firefox', use: { ...devices['Desktop Firefox'] } }],
});
