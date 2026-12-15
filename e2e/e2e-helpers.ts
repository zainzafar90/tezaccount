import type { APIRequestContext, Page, Request } from '@playwright/test';
import { expect } from '@playwright/test';
import { createDb } from '../packages/db/src/index.js';
import { smartModulesSchema } from '../packages/shared/src/price-lists-settings-schemas.js';
import { resolvePgTarget } from './run-e2e-pg.mjs';
import { assertTenantInvariants } from '../apps/api/src/__tests__/tenant-invariants.oracle.js';

const E2E_APP_DB_URL = resolvePgTarget(process.env, { root: process.cwd() }).appUrl;

export const ALL_SMART_MODULE_KEYS = Object.keys(smartModulesSchema.shape);
export const ALL_SMART_MODULES = Object.fromEntries(ALL_SMART_MODULE_KEYS.map((key) => [key, true]));

let sharedAppDb: ReturnType<typeof createDb> | null = null;

export function getE2eAppDb() {
  if (!sharedAppDb) {
    sharedAppDb = createDb(E2E_APP_DB_URL);
  }

  return sharedAppDb;
}

export function attachBrowserErrorGuards(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('response', (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.request().method()} ${res.url()}`);
    }
  });

  return {
    assertClean(opts?: { allowHttpStatuses?: number[] }) {
      const allowed = opts?.allowHttpStatuses ?? [];
      const unexpectedConsole = consoleErrors.filter(
        (msg) => !allowed.some((code) => msg.includes(`status of ${code}`))
      );

      expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
      expect(unexpectedConsole, `Console errors: ${unexpectedConsole.join('; ')}`).toEqual([]);
      expect(serverErrors, `HTTP 5xx responses: ${serverErrors.join('; ')}`).toEqual([]);
    },
  };
}

export async function getActiveOrgId(request: APIRequestContext): Promise<string> {
  const res = await request.get('/api/session');

  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { organization?: { id?: string } };
  const orgId = body.organization?.id ?? '';

  expect(orgId).toMatch(/^[0-9a-f-]{36}$/i);

  return orgId;
}

export async function enableModulesForE2e(request: APIRequestContext): Promise<void> {
  const res = await request.get('/api/settings/smart');

  expect(res.ok()).toBe(true);
  const current = (await res.json()) as {
    preset?: string;
    modules?: Record<string, boolean>;
    preferences?: Record<string, unknown>;
  };

  const put = await request.put('/api/settings/smart', {
    data: {
      preset: current.preset ?? 'wholesale',
      modules: {
        ...(current.modules ?? {}),
        fx: true,
        fixedAssets: true,
        manufacturing: true,
        pos: true,
      },
      preferences: {
        ...(current.preferences ?? {}),
        allowPosCreditSales: true,
      },
    },
  });

  expect(put.ok()).toBe(true);
}

export async function withAllSmartModules(request: APIRequestContext): Promise<() => Promise<void>> {
  const res = await request.get('/api/settings/smart');

  expect(res.ok()).toBe(true);
  const previous = (await res.json()) as {
    preset?: string;
    modules?: Record<string, boolean>;
    preferences?: Record<string, unknown>;
  };

  const put = await request.put('/api/settings/smart', {
    data: {
      preset: previous.preset ?? 'wholesale',
      modules: ALL_SMART_MODULES,
      preferences: { ...(previous.preferences ?? {}), allowPosCreditSales: true },
    },
  });

  expect(put.ok()).toBe(true);

  return async () => {
    const restoreRes = await request.put('/api/settings/smart', {
      data: {
        preset: previous.preset ?? 'wholesale',
        modules: previous.modules ?? {},
        preferences: previous.preferences ?? {},
      },
    });

    expect(restoreRes.ok()).toBe(true);
  };
}

export function attachApiActivityGuard(page: Page) {
  const inFlight = new Set<Request>();
  const errors: string[] = [];

  page.on('request', (req) => {
    if (req.url().includes('/api/')) {
      inFlight.add(req);
    }
  });
  page.on('requestfinished', (req) => {
    inFlight.delete(req);
  });
  page.on('requestfailed', (req) => {
    inFlight.delete(req);

    if (req.url().includes('/api/')) {
      errors.push(`FAILED ${req.method()} ${req.url()} (${req.failure()?.errorText ?? 'unknown'})`);
    }
  });
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 400) {
      errors.push(`${res.status()} ${res.request().method()} ${res.url()}`);
    }
  });

  return {
    async waitForSettled(label: string) {
      await expect.poll(() => inFlight.size, {
        message: `${label} still has pending /api/ requests`,
        timeout: 15_000,
      }).toBe(0);
    },
    assertNoApiErrors(label: string) {
      expect(errors, `${label}: ${errors.join('; ')}`).toEqual([]);
    },
  };
}

export async function assertE2eTenantInvariants(request: APIRequestContext, stage: string): Promise<void> {
  const orgId = await getActiveOrgId(request);

  await assertTenantInvariants(getE2eAppDb(), orgId, stage);
}
