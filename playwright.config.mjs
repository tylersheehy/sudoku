// Browser tests: a real Chromium with the extension loaded. Run: npm run test:browser
// The report, with screenshots and video of every test, goes to build/browser-report/.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/browser',
  outputDir: 'build/browser-results',
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: !!process.env.CI,
  retries: 0, // a test that only passes sometimes is a problem to fix, not to hide
  reporter: [
    [process.env.CI ? 'github' : 'list'],
    ['html', { outputFolder: 'build/browser-report', open: 'never' }],
  ],
});
