import { expect, test } from '@playwright/test';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

test('Local-first search and hover statement prefetch work on Customers', async ({ request, page }) => {
  const guard = attachBrowserErrorGuards(page);
  const tag = crypto.randomUUID().slice(0, 6).toUpperCase();
  const name = `Perf Buyer ${tag}`;
  const created = await request.post('/api/masters/customers', {
    data: { businessName: name, phone: '03005551212', termDays: 15 },
  });

  expect(created.status(), await created.text()).toBe(201);
  const customerId = ((await created.json()) as { customer: { id: string } }).customer.id;

  await page.goto('/sales/customers');
  await page.waitForLoadState('networkidle');

  let releaseSearch: () => void = () => {};
  const holdSearch = new Promise<void>((resolve) => {
    releaseSearch = resolve;
  });

  await page.route('**/api/sales/customers**', async (route) => {
    if (new URL(route.request().url()).searchParams.get('q') === name) {
      await holdSearch;
    }

    await route.continue();
  });

  const rowButton = page.getByRole('button', { name });

  await page.getByPlaceholder(/Search customer name/i).fill(name);
  await expect(rowButton).toBeVisible();
  releaseSearch();
  await page.unroute('**/api/sales/customers**');

  let stmtRequests = 0;
  const stmtPrefetched = page.waitForRequest(
    (req) => new URL(req.url()).pathname === `/api/sales/customers/${customerId}/statement`
  );

  page.on('request', (req) => {
    if (new URL(req.url()).pathname === `/api/sales/customers/${customerId}/statement`) {
      stmtRequests += 1;
    }
  });

  await rowButton.hover();
  await stmtPrefetched;
  const beforeClick = stmtRequests;

  await rowButton.click();
  await expect(page.getByRole('heading', { name: 'Customer Statement' })).toBeVisible();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  expect(stmtRequests).toBe(beforeClick);
  guard.assertClean();
});

test('Khata route gets pre-JS boot shell while public share token stays isolated', async ({ page }) => {
  const errors: string[] = [];
  let sessionPrefetch = 0;

  page.on('pageerror', (err) => errors.push(err.message));
  await page.addInitScript(() => {
    localStorage.setItem('tezaccount_shell_hint', JSON.stringify({ orgName: 'Boot Check Org' }));
  });
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.route('**/api/session', (route) => {
    sessionPrefetch += 1;

    return route.fulfill({ json: { authenticated: false, hasOrganization: false } });
  });

  await page.goto('/khata', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.tz-boot')).toBeVisible();
  expect(sessionPrefetch).toBeGreaterThanOrEqual(1);

  sessionPrefetch = 0;
  await page.goto('/khata/public-share-token', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.tz-boot')).toHaveCount(0);
  expect(sessionPrefetch).toBe(0);
  expect(errors).toEqual([]);
});

test('Workspace-scoped IndexedDB query cache warms dashboard reload and isolates branch switches', async ({ request, page }) => {
  const guard = attachBrowserErrorGuards(page);
  const code = 'B' + crypto.randomUUID().slice(0, 5).toUpperCase();
  const branchName = `Second Branch ${code}`;
  const created = await request.post('/api/organization/branches', {
    data: { code, name: branchName, phone: '', address: '', isDefault: false },
  });

  expect(created.status(), await created.text()).toBe(201);
  const newBranchId = ((await created.json()) as { branch: { id: string } }).branch.id;

  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(/Cash Flow|Sales vs Returns|Receivables/i).first()).toBeVisible();

  await expect.poll(() =>
    page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          const req = indexedDB.open('tezaccount_query_cache_v1', 1);

          req.onsuccess = () => {
            const db = req.result;

            if (!db.objectStoreNames.contains('entries')) {
              resolve(false);

              return;
            }

            const tx = db.transaction('entries', 'readonly');
            const all = tx.objectStore('entries').getAll();

            tx.oncomplete = () =>
              resolve((all.result as Array<{ queryKey?: unknown[] }>).some((e) => e.queryKey?.[0] === 'dashboard'));
            tx.onerror = () => resolve(false);
          };
          req.onerror = () => resolve(false);
        })
    )
  ).toBe(true);

  let releaseDash: () => void = () => {};
  const holdDash = new Promise<void>((resolve) => {
    releaseDash = resolve;
  });
  const dashRes = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/dashboard/overview');

  await page.route('**/api/dashboard/overview**', async (route) => {
    await holdDash;
    await route.continue();
  });

  await page.reload();
  await expect(page.getByText(/Cash Flow|Sales vs Returns|Receivables/i).first()).toBeVisible();
  releaseDash();
  await dashRes;
  await page.unroute('**/api/dashboard/overview**');
  await page.waitForLoadState('networkidle');

  const dashReqs: string[] = [];

  page.on('request', (req) => {
    const url = new URL(req.url());

    if (url.pathname === '/api/dashboard/overview') {
      dashReqs.push(req.headers()['x-branch-id'] ?? '');
    }
  });

  const picker = page.getByRole('combobox', { name: /Working at/i }).or(page.locator('button[aria-label="Working at"]')).first();

  await picker.click();
  await page.getByRole('option', { name: branchName }).or(page.getByText(branchName)).first().click();
  await page.waitForLoadState('networkidle');
  expect(dashReqs).toEqual([newBranchId]);
  guard.assertClean();
});

test('Static-shell Service Worker serves /sw.js no-cache, 404s missing assets, and boots React offline on /pos', async ({ request, page }) => {
  const guard = attachBrowserErrorGuards(page);

  await enableModulesForE2e(request);

  const swRes = await request.get('/sw.js');

  expect(swRes.status()).toBe(200);
  expect(swRes.headers()['cache-control']).toBe('no-cache');

  const missingAsset = await request.get('/assets/nonexistent-chunk-12345.js');

  expect(missingAsset.status()).toBe(404);

  await page.goto('/pos');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForLoadState('networkidle');

  const swState = await page.evaluate(async () => {
    const names = await caches.keys();
    const cachedUrls: string[] = [];

    for (const name of names) {
      const cache = await caches.open(name);

      for (const req of await cache.keys()) {
        cachedUrls.push(new URL(req.url).pathname);
      }
    }

    return { controlled: Boolean(navigator.serviceWorker.controller), cachedUrls };
  });

  expect(swState.controlled).toBe(true);
  expect(swState.cachedUrls.some((p) => p.startsWith('/api/'))).toBe(false);
  expect(swState.cachedUrls).toContain('/index.html');

  const offlineErrors: string[] = [];
  const offlinePage = await page.context().newPage();

  offlinePage.on('pageerror', (err) => offlineErrors.push(err.message));
  await page.context().setOffline(true);
  await offlinePage.goto('/pos', { waitUntil: 'domcontentloaded' });
  await expect(offlinePage.getByRole('button', { name: /Retry|Try Again/i })).toBeVisible();
  await page.context().setOffline(false);
  expect(offlineErrors).toEqual([]);
  await offlinePage.close();
  guard.assertClean();
});
