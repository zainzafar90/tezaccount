import { expect, test, type Page } from '@playwright/test';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';
import { expectFocusStop, tabThrough, tabUntil } from './pos-focus-helpers.js';

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1024, height: 600 },
];

function escapeRe(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function openPos(page: Page) {
  await page.goto('/pos');
  const tiles = page.locator('[data-pos-product-id]');

  await expect(tiles.nth(1)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Filter by product category' })).toBeVisible();
  const codes = await tiles.locator('p .font-mono-num').allInnerTexts();
  const names = await tiles.locator('p.line-clamp-2').allInnerTexts();

  return { search: page.locator('[data-pos-search="true"]'), codes, names };
}

test.describe('POS selling by keyboard', () => {
  /* These flows drive the product grid */
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('tezaccount_pos_entry_mode', 'catalog'));
  });

  test.beforeAll(async ({ request }) => {
    await enableModulesForE2e(request);
    const res = await request.post('/api/masters/categories', { data: { name: 'Chargers' } });

    expect([201, 409]).toContain(res.status());
  });

  for (const viewport of VIEWPORTS) {
    test(`walk-in cash sale using only scan, Tab and Enter at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      const guard = attachBrowserErrorGuards(page);

      await page.setViewportSize(viewport);
      const { search, codes, names } = await openPos(page);

      await search.pressSequentially(codes[0] ?? '');
      await page.keyboard.press('Enter');
      await search.pressSequentially(`2*${codes[1] ?? ''}`);
      await page.keyboard.press('Enter');
      await expect(page.locator('[data-pos-line-control="remove"]')).toHaveCount(2);
      await expectFocusStop(page, /Scan barcode/);

      const lineStops = names.slice(0, 2).flatMap((name) => [
        new RegExp(`^Decrease ${escapeRe(name)}`), new RegExp(`^Increase ${escapeRe(name)}`), /^Remove item$/,
      ]);
      const stops = [
        /^Filter by product category$/, /^Cash$/, /^Customer/, /^Till/, ...lineStops, /^PKR$/, /^%$/, /^Counter Discount$/, /^Notes$/, /^Payment Method$/, /^Amount Received$/,
      ];

      await tabThrough(page, 'Tab', stops);
      await page.keyboard.type('10000');
      await expect(page.locator('[data-pos-change-due="true"]')).toBeVisible();
      await tabThrough(page, 'Tab', [/^Complete Sale/]);
      await tabThrough(page, 'Shift+Tab', [...stops].reverse());
      await tabThrough(page, 'Shift+Tab', [/Scan barcode/]);
      await tabUntil(page, /^Complete Sale/);

      const [res] = await Promise.all([
        page.waitForResponse((r) => r.url().includes('/api/pos/checkout') && r.request().method() === 'POST'),
        page.keyboard.press('Enter'),
      ]);

      expect(res.status()).toBe(201);
      await expectFocusStop(page, /^New Sale$/);
      await tabThrough(page, 'Tab', [/^Close dialog$/, /^Print$/, /^80mm PDF$/, /^New Sale$/]);
      await tabThrough(page, 'Shift+Tab', [/^80mm PDF$/, /^Print$/, /^Close dialog$/, /^New Sale$/]);

      await page.keyboard.press('Enter');
      await expect(page.locator('[data-pos-receipt-dialog="true"]')).toBeHidden();
      await expect(page.locator('[data-pos-empty-cart="true"]')).toBeVisible();
      await expectFocusStop(page, /Scan barcode/);
      await expect(page.getByLabel('Amount Received')).toHaveValue('');
      guard.assertClean();
    });
  }

  test('a pending Customer search never offers the previous results for keyboard selection', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);
    const customer = page.locator('#pos-customer-input');
    const options = page.getByRole('option');
    const lookup = (url: URL) => url.pathname === '/api/masters/search' && url.searchParams.get('q') === 'Bism';
    const syncGate = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    const pending = Promise.withResolvers<void>();

    await page.route('**/api/masters/sync*type=customers*', async route => {
      await syncGate.promise;
      await route.continue();
    });
    await page.route(lookup, async route => {
      pending.resolve();
      await gate.promise;
      await route.continue();
    });
    await openPos(page);
    await customer.focus();
    await expect(options.first()).toBeVisible();

    try {
      await customer.fill('Bism');
      expect(await options.count()).toBe(0);
      await pending.promise;
      await page.keyboard.press('ArrowDown');
      expect(await options.count()).toBe(0);
    } finally {
      gate.resolve();
      syncGate.resolve();
    }

    await expect(options.first()).toContainText('Bismillah');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(customer).toHaveValue(/Bismillah/);
    await customer.fill('zzMissingCustomer');
    await expect(page.getByText(/No matches|No results/i)).toBeVisible();
    await expect(options).toHaveCount(0);
    await customer.press('Escape');
    await expect(customer).toHaveValue(/Bismillah/);
    guard.assertClean();
  });

  test('credit sale to a regular customer with a part payment, keyboard only', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.setViewportSize({ width: 1280, height: 720 });
    const { search, codes } = await openPos(page);
    const customer = page.locator('#pos-customer-input');

    await search.pressSequentially(codes[0] ?? '');
    await page.keyboard.press('Enter');

    await tabThrough(page, 'Tab', [/^Filter by product category$/, /^Cash$/]);
    await page.keyboard.press('ArrowRight');
    await expectFocusStop(page, /^Credit$/);
    await expect(page.getByRole('radio', { name: 'Credit' })).toHaveAttribute('aria-checked', 'true');

    await tabThrough(page, 'Tab', [/^Customer$/]);
    await page.keyboard.type('Bism');
    await expect(page.getByRole('option', { name: /Bismillah/ }).first()).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(customer).toHaveValue(/Bismillah/);
    await expectFocusStop(page, /^Customer$/);

    await tabUntil(page, /^Paid Now/);
    await page.keyboard.type('500');
    await expect(page.getByText('Adding to customer account')).toBeVisible();
    await expect(page.locator('[data-pos-checkout-btn="true"]')).toBeEnabled();

    const [res] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/pos/checkout') && r.request().method() === 'POST'),
      page.keyboard.press('Enter'),
    ]);

    expect(res.status()).toBe(201);
    await expectFocusStop(page, /^New Sale$/);
    await page.keyboard.press('Enter');
    await expectFocusStop(page, /Scan barcode/);
    await expect(customer).toHaveValue('');
    await expect(page.getByRole('radio', { name: 'Cash' })).toHaveAttribute('aria-checked', 'true');
    guard.assertClean();
  });

  test('shows zero-stock items disabled, caps cart quantity, and disables immediately after selling last unit', async ({ page, request }) => {
    const guard = attachBrowserErrorGuards(page);
    const code = `OOS-${Date.now().toString(36).toUpperCase()}`;
    const created = await request.post('/api/masters/products', {
      data: { code, name: `Flex ${code}`, salePriceMajor: '550', purchaseCostMajor: '200' },
    });

    expect(created.status(), await created.text()).toBe(201);
    const productId = (await created.json()).product.id as string;

    await page.setViewportSize({ width: 1280, height: 720 });
    const { search } = await openPos(page);

    await search.fill(code);
    const tile = page.locator(`[data-pos-product-id="${productId}"]`);

    await expect(tile).toBeVisible();
    await expect(tile).toBeDisabled();
    await expect(tile).toHaveAttribute('data-pos-out-of-stock', '1');
    await expect(tile).toContainText('Out of stock');

    const stocked = await request.post('/api/inventory/adjustments', {
      headers: { 'Idempotency-Key': `stk-${code}` },
      data: { productId, direction: 'in', qty: 1, date: new Date().toISOString().slice(0, 10), unitCostMajor: '200' },
    });

    expect(stocked.status(), await stocked.text()).toBe(201);
    await page.reload();
    await page.locator('[data-pos-search="true"]').fill(code);
    await expect(tile).toBeEnabled();
    await tile.click();
    await expect(page.getByRole('button', { name: `Increase Flex ${code}` })).toBeDisabled();
    await page.locator('[data-pos-checkout-btn="true"]').click();
    await expect(page.locator('[data-pos-new-sale="true"]')).toBeVisible();
    await page.locator('[data-pos-new-sale="true"]').click();
    await page.locator('[data-pos-search="true"]').fill(code);
    await expect(tile).toBeVisible();
    await expect(tile).toBeDisabled();
    await expect(tile).toContainText('Out of stock');
    guard.assertClean();
  });
});
