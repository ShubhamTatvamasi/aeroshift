import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4324',
    browserName: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 800 },
    launchOptions: {
      executablePath: process.env.CHROME_PATH || undefined,
    },
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4324 --ignore-lock',
    url: 'http://127.0.0.1:4324/aeroshift/',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
