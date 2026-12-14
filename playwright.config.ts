import { defineConfig } from '@playwright/test';
import { resolvePgTarget } from './e2e/run-e2e-pg.mjs';

const pg = resolvePgTarget(process.env, { root: process.cwd() });

process.env.E2E_PG_HOST = pg.host;
process.env.E2E_PG_PORT = pg.port;
process.env.E2E_PG_SUPER = pg.superUser;
process.env.E2E_BASE_DB = pg.baseDb;
process.env.E2E_DB_NAME = pg.runDb;
process.env.E2E_APP_ROLE = pg.appRole;
process.env.E2E_AUTH_ROLE = pg.authRole;
process.env.E2E_APP_PASSWORD = pg.appPassword;
process.env.E2E_AUTH_PASSWORD = pg.authPassword;
process.env.E2E_PG_QUERY = pg.urlQuery;
process.env.E2E_DATABASE_URL = pg.appUrl;
process.env.E2E_DATABASE_AUTH_URL = pg.authUrl;
process.env.E2E_PORT = pg.e2ePort;

const BASE_URL = `http://127.0.0.1:${pg.e2ePort}`;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  failOnFlakyTests: Boolean(process.env.CI),
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: process.env.E2E_EXTERNAL_SERVER === '1'
    ? undefined
    : {
      command: 'node e2e/start-e2e-server.mjs',
      url: `${BASE_URL}/api/health`,
      reuseExistingServer: false,
      timeout: 90_000,
    },
});
