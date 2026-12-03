import { defineConfig, devices } from '@playwright/test';

/**
 * Leistungsmessung auf gedrosselter CPU (Handy, schwaches Gerät). Aufruf: npm run leistung
 * Vorher bauen (npm run build); Ergebnis in test-results/leistung/bericht.md.
 */
const PORT = 4321;

export default defineConfig({
  testDir: '.',
  testMatch: 'leistung.spec.ts',
  timeout: 600_000,
  workers: 1,
  reporter: 'list',
  outputDir: '../../test-results/leistung',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'de-DE',
    actionTimeout: 30_000,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: process.env.PW_CHROMIUM_PATH
          ? { executablePath: process.env.PW_CHROMIUM_PATH }
          : {},
      },
    },
  ],
  webServer: {
    command: `rm -rf .leistung-data && NODE_ENV=production PORT=${PORT} DATA_DIR=.leistung-data NODE_OPTIONS=--disable-warning=ExperimentalWarning npx tsx apps/server/src/index.ts`,
    cwd: '../..',
    url: `http://localhost:${PORT}/api/me`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
