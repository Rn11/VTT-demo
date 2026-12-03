import { defineConfig, devices } from '@playwright/test';

/** Erzeugt die Wiki-Bilder (docs/wiki/bilder) mit Beispielinhalten. Aufruf: npm run wiki:bilder */
const PORT = 4320;

export default defineConfig({
  testDir: '.',
  testMatch: 'bilder.spec.ts',
  timeout: 180_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: 'list',
  outputDir: '../../test-results/wiki-bilder',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    actionTimeout: 15_000,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 760 },
        launchOptions: process.env.PW_CHROMIUM_PATH
          ? { executablePath: process.env.PW_CHROMIUM_PATH }
          : {},
      },
    },
  ],
  webServer: {
    command: `rm -rf .wiki-data && NODE_ENV=production PORT=${PORT} DATA_DIR=.wiki-data NODE_OPTIONS=--disable-warning=ExperimentalWarning npx tsx apps/server/src/index.ts`,
    cwd: '../..',
    url: `http://localhost:${PORT}/api/me`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
