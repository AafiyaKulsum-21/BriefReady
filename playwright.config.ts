import { defineConfig } from '@playwright/test'

/**
 * One browser, one local server. The dev server is the real app: Vite plus the
 * Worker, so the analysis request runs the same path as production.
 *
 * The tests use the installed Google Chrome rather than downloading a second
 * browser. No user data is read: each run gets a fresh profile.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5345',
    channel: 'chrome',
    headless: true,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'bun run dev',
    url: 'http://127.0.0.1:5345',
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
