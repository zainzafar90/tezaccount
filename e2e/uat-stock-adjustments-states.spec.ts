import { expect, test } from '@playwright/test';
import { attachBrowserErrorGuards } from './e2e-helpers.js';

function createGate() {
  let release = () => {};
  const promise = new Promise<void>((resolveGate) => {
    release = resolveGate;
  });

  return { promise, release };
}

test('UAT interactive: Stock Adjustments handles initial load, keepPreviousData search loading, and awaited retry recovery', async ({ page, request }) => {
  const guard = attachBrowserErrorGuards(page);
  const masters = (await (await request.get('/api/masters?limit=5')).json()) as { products: Array<{ id: string }> };
  const productId = masters.products[0]?.id;

  expect(productId).toBeTruthy();
  const pktToday = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const seedRes = await request.post('/api/inventory/adjustments', {
    headers: { 'Idempotency-Key': `uat-adj-state-${crypto.randomUUID()}` },
    data: { direction: 'in', date: pktToday, productId, qty: 2, unitCostMajor: '250' },
  });

  expect(seedRes.status()).toBe(201);
  const seeded = (await seedRes.json()) as { voucherNo: string };
  const initialCount = (await (await request.get('/api/inventory/adjustments?limit=1&offset=0')).json()) as { totalAdjustments: number };

  expect(initialCount.totalAdjustments).toBeGreaterThanOrEqual(1);

  const initialGate = createGate();
  const searchGate = createGate();
  const retryGate = createGate();
  const headerRetryGate = createGate();
  let mode: 'hold-initial' | 'pass' | 'hold-search' | 'fail' | 'hold-retry' | 'fail-count-only' | 'hold-header-retry' = 'hold-initial';
  const readMode = () => mode;

  await page.route('**/api/inventory/adjustments*', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();

      return;
    }

    const isCountOnly = route.request().url().includes('limit=1');
    const cur = readMode();

    if (cur === 'hold-initial') {
      await initialGate.promise;
      await route.continue();
    } else if (cur === 'hold-search') {
      await searchGate.promise;
      await route.continue();
    } else if (cur === 'fail' || (cur === 'fail-count-only' && isCountOnly)) {
      await route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: 'simulated failure' }) });
    } else if (cur === 'hold-retry') {
      await retryGate.promise;

      if (readMode() === 'fail-count-only' && isCountOnly) {
        await route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: 'simulated count failure' }) });
      } else {
        await route.continue();
      }
    } else if (cur === 'hold-header-retry' && isCountOnly) {
      await headerRetryGate.promise;
      await route.continue();
    } else {
      await route.continue();
    }
  });

  try {
    await page.goto('/inventory/adjustments', { waitUntil: 'domcontentloaded' });

    const content = page.locator('[data-page-content]');

    await expect(content.getByRole('heading', { name: 'Stock Adjustments', exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(content.locator('h1').locator('../..').locator('p').first()).toContainText(/loading adjustments/i);
    await expect(content.locator('h1').locator('../..').locator('p').first()).not.toContainText(/\b0\s+adjustments?\b/i);
    await expect(content.locator('table[aria-busy="true"]')).toHaveCount(1);
    await expect(content).toContainText(/Loading stock adjustments\.\.\./i);
    await expect(content).not.toContainText(/No stock adjustments posted yet\./i);

    mode = 'pass';
    initialGate.release();
    await expect(content.locator('table[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
    await expect(content).not.toContainText(/Loading stock adjustments\.\.\./i);

    const searchInput = content.getByRole('searchbox');
    const [emptyRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/inventory/adjustments') && res.url().includes('ZZZ-NO-MATCH-99999')),
      searchInput.fill('ZZZ-NO-MATCH-99999'),
    ]);

    expect(emptyRes.status()).toBe(200);
    await expect(content).toContainText(/No stock adjustments posted yet\./i, { timeout: 15_000 });
    await expect(content.locator('table[aria-busy="true"]')).toHaveCount(0);

    mode = 'hold-search';
    const nextReqPromise = page.waitForRequest((req) => req.url().includes('/api/inventory/adjustments') && req.url().includes('ADJ-NEXT'));

    await searchInput.fill('ADJ-NEXT');
    await nextReqPromise;
    await expect(content.locator('table[aria-busy="true"]')).toHaveCount(1);
    await expect(content).toContainText(/Loading stock adjustments\.\.\./i);
    await expect(content).not.toContainText(/No stock adjustments posted yet\./i);

    mode = 'pass';
    const [searchDoneRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/inventory/adjustments') && res.url().includes('ADJ-NEXT')),
      Promise.resolve().then(() => searchGate.release()),
    ]);

    expect(searchDoneRes.status()).toBe(200);
    await expect(content.locator('table[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });

    mode = 'fail';
    await page.goto('/inventory/adjustments', { waitUntil: 'domcontentloaded' });
    await expect(content.getByText(/Failed to load stock adjustments/i)).toBeVisible({ timeout: 15_000 });
    await expect(content).not.toContainText(/No stock adjustments posted yet\./i);

    const headerBlock = content.locator('h1').locator('../..');
    const headerSummary = headerBlock.locator('p').first();

    await expect(headerSummary).toContainText(/adjustments unavailable/i);
    await expect(headerSummary).not.toContainText(/\b0\s+adjustments?\b/i);

    mode = 'hold-retry';
    const retryReqPromise = page.waitForRequest((req) => req.url().includes('/api/inventory/adjustments') && req.url().includes('limit=25') && req.method() === 'GET');

    await content.getByRole('button', { name: /Retry|Try Again/i }).last().click();
    await retryReqPromise;
    await expect(content.locator('table[aria-busy="true"]')).toHaveCount(1);
    await expect(content).toContainText(/Loading stock adjustments\.\.\./i);

    /* Mixed recovery: list succeeds while count fails */
    mode = 'fail-count-only';
    const retryListPromise = page.waitForResponse(
      (res) => res.url().includes('/api/inventory/adjustments') && res.url().includes('limit=25') && res.request().method() === 'GET',
    );
    const failedCountPromise = page.waitForResponse(
      (res) => res.url().includes('/api/inventory/adjustments') && res.url().includes('limit=1') && res.request().method() === 'GET',
    );

    retryGate.release();
    const [retryRes, failedCountRes] = await Promise.all([retryListPromise, failedCountPromise]);

    expect(retryRes.status()).toBe(200);
    expect(failedCountRes.status()).toBe(422);
    const retryBody = (await retryRes.json()) as { totalAdjustments: number; adjustments: Array<{ voucherNo: string }> };

    expect(retryBody.totalAdjustments).toBeGreaterThanOrEqual(initialCount.totalAdjustments);
    await expect(content.getByText(/Failed to load stock adjustments/i)).toHaveCount(0, { timeout: 15_000 });
    await expect(content.locator('table[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
    await expect(content).not.toContainText(/Loading stock adjustments\.\.\./i);
    await expect(content.locator('table tbody').first()).toContainText(seeded.voucherNo);
    await expect(headerSummary).toContainText(/adjustments unavailable/i);
    await expect(headerSummary).not.toContainText(/\b0\s+adjustments?\b/i);

    mode = 'hold-header-retry';
    const headerRetryReq = page.waitForRequest(
      (req) => req.url().includes('/api/inventory/adjustments') && req.url().includes('limit=1') && req.method() === 'GET',
    );
    const headerRetryResPromise = page.waitForResponse(
      (res) => res.url().includes('/api/inventory/adjustments') && res.url().includes('limit=1') && res.request().method() === 'GET',
    );

    await headerBlock.getByRole('button', { name: /Retry|Try Again/i }).click();
    await headerRetryReq;
    await expect(headerSummary).toContainText(/loading adjustments/i);
    await expect(headerSummary).not.toContainText(/\b0\s+adjustments?\b/i);

    mode = 'pass';
    headerRetryGate.release();
    const headerRetryRes = await headerRetryResPromise;

    expect(headerRetryRes.status()).toBe(200);
    await expect(headerSummary).toContainText(new RegExp(`\\b${retryBody.totalAdjustments}\\s+adjustments?\\b`, 'i'));
    await expect(headerBlock.getByRole('button', { name: /Retry|Try Again/i })).toHaveCount(0);

    guard.assertClean({ allowHttpStatuses: [422] });
  } finally {
    initialGate.release();
    searchGate.release();
    retryGate.release();
    headerRetryGate.release();
    await page.unroute('**/api/inventory/adjustments*');
  }
});
