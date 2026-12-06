import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const backendPort = process.env.CANDLETRACKER_E2E_BACKEND_PORT ?? '3101';
const frontendPort = process.env.CANDLETRACKER_E2E_FRONTEND_PORT ?? '5174';

const e2eDbDir =
  process.env.CANDLETRACKER_E2E_DB_DIR ??
  fs.mkdtempSync(path.join(os.tmpdir(), 'candletracker-e2e-'));
process.env.CANDLETRACKER_E2E_DB_DIR = e2eDbDir;
const e2eDbPath = path.join(e2eDbDir, 'candletracker-e2e.sqlite');

const explicitBrowserPath = process.env.PLAYWRIGHT_EXECUTABLE_PATH?.trim();
const chromiumExecutablePath =
  explicitBrowserPath && explicitBrowserPath !== 'auto'
    ? explicitBrowserPath
    : fs.existsSync('/usr/bin/chromium')
      ? '/usr/bin/chromium'
      : undefined;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [['list']],
  globalTeardown: './e2e/global-teardown.ts',
  use: {
    baseURL: `http://127.0.0.1:${frontendPort}`,
    headless: true,
    ...(chromiumExecutablePath
      ? { launchOptions: { executablePath: chromiumExecutablePath } }
      : {}),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: {
        viewport: { width: 1440, height: 900 },
        hasTouch: false,
        isMobile: false,
      },
    },
    {
      name: 'mobile',
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
  webServer: [
    {
      command: 'node backend/dist/server.js',
      url: `http://127.0.0.1:${backendPort}/api/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        ...process.env,
        PORT: backendPort,
        HOST: '127.0.0.1',
        CANDLETRACKER_DB_PATH: e2eDbPath,
        CANDLETRACKER_DISABLE_PERSONAL_SEED: '1',
      },
    },
    {
      command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ${frontendPort} --strictPort`,
      cwd: path.resolve(__dirname, 'frontend'),
      url: `http://127.0.0.1:${frontendPort}/`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        ...process.env,
        CANDLETRACKER_API_PROXY_TARGET: `http://127.0.0.1:${backendPort}`,
      },
    },
  ],
});
