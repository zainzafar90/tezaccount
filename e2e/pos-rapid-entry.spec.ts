import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

const key = `RE${Date.now()}`;
const items = {
  cable: { code: `${key}A`, name: `Rapid Cable ${key}`, price: '1200', stock: 40, type: 'stock' },
  charger: { code: `${key}B`, name: `Rapid Charger ${key}`, price: '2500', stock: 40, type: 'stock' },
  fitting: { code: `${key}S`, name: `Rapid Fitting ${key}`, price: '500', stock: 0, type: 'service' },
  ghost: { code: `${key}Z`, name: `Rapid Ghost ${key}`, price: '900', stock: 0, type: 'stock' },
} as const;
const ids: Record<keyof typeof items, string> = { cable: '', charger: '', fitting: '', ghost: '' };

async function createItem(request: APIRequestContext, item: (typeof items)[keyof typeof items]): Promise<string> {
  const created = await request.post('/api/masters/products', {
    data: { code: item.code, name: item.name, productType: item.type, salePriceMajor: item.price, purchaseCostMajor: '300' },
  });

  expect(created.status(), await created.text()).toBe(201);
  const productId = (await created.json()).product.id as string;

  if (item.stock > 0) {
    const stock = await request.post('/api/inventory/adjustments', {
      headers: { 'Idempotency-Key': `${item.code}-stock` },
      data: { productId, direction: 'in', qty: item.stock, date: new Date().toISOString().slice(0, 10), unitCostMajor: '300' },
    });

    expect(stock.status(), await stock.text()).toBe(201);
  }

  return productId;
}

async function openRapidEntry(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/pos');
  const search = page.getByRole('combobox', { name: 'Product search' });

  await expect(page.locator('[data-pos-rapid-entry="true"]')).toBeVisible();
  await expect(search).toBeFocused();

  return search;
}

async function addByKeyboard(page: Page, text: string, expectName: string) {
  await page.keyboard.type(text);
  await expect(page.getByRole('option').first()).toContainText(expectName);
  await page.keyboard.press('Enter');
}

function checkout(page: Page) {
  return page.waitForResponse((r) => r.url().endsWith('/api/pos/checkout') && r.request().method() === 'POST');
}

test.describe('POS Rapid Entry', () => {
  test.beforeAll(async ({ request }) => {
    await enableModulesForE2e(request);

    for (const name of Object.keys(items) as Array<keyof typeof items>) {
      ids[name] = await createItem(request, items[name]);
    }
  });

  test.afterAll(async ({ request }) => {
    for (const id of Object.values(ids).filter(Boolean)) {
      await request.patch(`/api/masters/products/${id}`, { data: { status: 'inactive' } });
    }
  });

  test('Enter commits into the row, Tab walks Qty, Rate and the next search, and the manual rate reaches checkout', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);
    const search = await openRapidEntry(page);
    const rows = page.locator('[data-pos-rapid-line]');

    await expect(page.getByRole('radio', { name: 'Rapid Entry' })).toHaveAttribute('aria-checked', 'true');
    await addByKeyboard(page, items.cable.code, items.cable.name);

    const qty = page.getByLabel(`Qty for ${items.cable.name}`);

    await expect(qty).toBeFocused();
    await expect(qty).toHaveValue('1');
    expect(await qty.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 1]);
    await page.keyboard.type('2');
    await page.keyboard.press('Tab');
    await expect(page.getByLabel(`Rate for ${items.cable.name}`)).toBeFocused();
    await page.keyboard.type('1000');
    await page.keyboard.press('Tab');
    await expect(search).toBeFocused();
    await expect(search).toHaveAttribute('aria-expanded', 'true');
    await expect(rows.nth(0).locator('[data-pos-rapid-amount]')).toHaveText('2,000.00');

    await page.keyboard.type(`3*${items.fitting.code}`);
    await expect(page.locator('[data-pos-rapid-multiplier]')).toHaveText('×3');
    await expect(page.getByRole('option').first()).toContainText('Service');
    await page.keyboard.press('Enter');
    await expect(page.getByLabel(`Qty for ${items.fitting.name}`)).toBeFocused();
    await expect(page.getByLabel(`Qty for ${items.fitting.name}`)).toHaveValue('3');
    await page.keyboard.press('Enter');
    await expect(search).toBeFocused();

    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('button', { name: `Remove ${items.fitting.name}` })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByLabel(`Rate for ${items.fitting.name}`)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(search).toBeFocused();

    await page.keyboard.type('typo');
    await page.keyboard.press('Escape');
    await expect(search).toHaveValue('');
    await expect(page.locator('[data-pos-rapid-subtotal]')).toContainText('3,500.00');
    await expect(page.locator('[data-pos-checkout-btn="true"]')).toContainText('3,500.00');

    const [sale] = await Promise.all([checkout(page), page.keyboard.press('F9')]);

    expect(sale.status()).toBe(201);
    expect(sale.request().postDataJSON().lines).toEqual([
      { productId: ids.cable, qty: 2, taxRatePct: 0, unitPriceMinor: '100000' },
      { productId: ids.fitting, qty: 3, taxRatePct: 0 },
    ]);
    expect(sale.request().postDataJSON().acceptedQuote.totalMinor).toBe('350000');
    expect((await sale.json()).receipt.totalMinor).toBe('350000');
    await expect(page.locator('[data-pos-new-sale="true"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(search).toBeFocused();
    await expect(rows).toHaveCount(0);
    guard.assertClean();
  });

  test('uncommitted search and invalid qty or rate block checkout and focus the offending cell', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);
    const search = await openRapidEntry(page);
    const issue = page.locator('[data-pos-rapid-issue="true"]');
    const cta = page.locator('[data-pos-checkout-btn="true"]');
    let posted = 0;

    page.on('request', (req) => {
      if (req.url().endsWith('/api/pos/checkout')) {
        posted += 1;
      }
    });

    await page.keyboard.type('half typed');
    await page.keyboard.press('Control+Enter');
    await expect(issue).toContainText('Finish or clear the product search');
    await expect(search).toBeFocused();
    await expect(search).toHaveAttribute('aria-invalid', 'true');
    await page.keyboard.press('Escape');
    await expect(search).toHaveValue('');
    await expect(issue).toHaveCount(0);

    await addByKeyboard(page, items.charger.code, items.charger.name);
    const qty = page.getByLabel(`Qty for ${items.charger.name}`);
    const rate = page.getByLabel(`Rate for ${items.charger.name}`);

    for (const bad of ['0', '-2', 'abc', '', '1000']) {
      await qty.fill(bad);
      await page.keyboard.press('Tab');
      await expect(qty).toBeFocused();
      await expect(issue).toContainText('whole quantity from 1 to 999');
    }

    await page.locator('h1').click();
    await expect(qty).toHaveValue('1000');
    await expect(cta).toBeEnabled();
    await cta.click();
    await expect(issue).toContainText('whole quantity from 1 to 999');
    await expect(qty).toBeFocused();
    await expect(qty).toHaveAttribute('aria-invalid', 'true');

    await qty.fill('2');
    await page.keyboard.press('Tab');
    await expect(rate).toBeFocused();
    await page.keyboard.type('0');
    await page.keyboard.press('F9');
    await expect(issue).toContainText('rate above zero');
    await expect(rate).toBeFocused();
    await rate.fill('2400.50');
    await expect(issue).toHaveCount(0);
    await expect(cta).toContainText('4,801.00');

    await search.focus();
    await page.keyboard.type(items.cable.code);
    await expect(page.getByRole('option').first()).toContainText(items.cable.name);
    await search.evaluate((el) => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 229, isComposing: true, bubbles: true }));
    });
    await expect(page.locator('[data-pos-rapid-line]')).toHaveCount(1);
    await expect(search).toHaveValue(items.cable.code);
    await page.keyboard.press('Escape');
    expect(posted).toBe(0);

    const [sale] = await Promise.all([checkout(page), page.keyboard.press('Control+Enter')]);

    expect(sale.status()).toBe(201);
    expect(sale.request().postDataJSON().lines).toEqual([{ productId: ids.charger, qty: 2, taxRatePct: 0, unitPriceMinor: '240050' }]);
    expect(posted).toBe(1);
    guard.assertClean();
  });

  test('Enter waits for the typed query instead of committing a stale highlighted result', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);
    const search = await openRapidEntry(page);
    const gate = Promise.withResolvers<void>();
    const pending = Promise.withResolvers<void>();

    await search.fill(key);
    await expect(page.getByRole('option')).toHaveCount(3);
    await expect(page.getByRole('option').first()).toContainText(items.cable.name);
    await expect(page.getByRole('option', { name: new RegExp(items.ghost.name) })).toHaveCount(0);

    await page.route((url) => url.pathname === '/api/masters/search' && url.searchParams.get('q') === items.charger.code, async (route) => {
      pending.resolve();
      await gate.promise;
      await route.continue();
    });
    await page.keyboard.type('B');
    await page.keyboard.press('Enter');
    await pending.promise;
    await page.waitForTimeout(400);
    await expect(page.locator('[data-pos-rapid-line]')).toHaveCount(0);

    gate.resolve();
    await expect(page.getByLabel(`Qty for ${items.charger.name}`)).toBeFocused();
    await expect(page.locator('[data-pos-rapid-line]')).toHaveCount(1);
    await expect(page.getByLabel(`Qty for ${items.cable.name}`)).toHaveCount(0);

    await page.keyboard.press('Enter');
    await page.keyboard.type(items.ghost.code);
    await expect(page.getByText(`No sellable items match "${items.ghost.code}"`)).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-pos-rapid-line]')).toHaveCount(1);
    guard.assertClean();
  });

  test('without price override permission Tab from Qty commits straight to the next search', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.route('**/api/session', async (route) => {
      const response = await route.fetch();
      const session = await response.json();

      await route.fulfill({
        response,
        json: { ...session, actorRole: 'manager', isOrgAdmin: false, permissions: { pos_counter: ['view', 'create'], products: ['view'], customers: ['view'] } },
      });
    });

    const search = await openRapidEntry(page);

    await addByKeyboard(page, items.cable.code, items.cable.name);
    await expect(page.getByLabel(`Qty for ${items.cable.name}`)).toBeFocused();
    await page.keyboard.type('4');
    await page.keyboard.press('Tab');
    await expect(search).toBeFocused();
    await expect(search).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByLabel(`Rate for ${items.cable.name}`)).toHaveCount(0);
    await expect(page.locator('[data-pos-rapid-line]').first()).toContainText('1,200.00');
    await expect(page.locator('[data-pos-rapid-line] [data-pos-rapid-amount]')).toHaveText('4,800.00');
    guard.assertClean();
  });

  test('the mode switch persists, Catalog keeps the grid and phones keep the handheld flow', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await openRapidEntry(page);
    await page.getByRole('radio', { name: 'Catalog' }).click();
    await expect(page.locator('[data-pos-product-id]').first()).toBeVisible();
    await expect(page.locator('[data-pos-rapid-entry="true"]')).toHaveCount(0);
    await expect(page.locator('[data-pos-search="true"]')).toBeFocused();

    await page.reload();
    await expect(page.getByRole('radio', { name: 'Catalog' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('[data-pos-product-id]').first()).toBeVisible();
    await page.getByRole('radio', { name: 'Catalog' }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('[data-pos-rapid-entry="true"]')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Rapid Entry' })).toHaveAttribute('aria-checked', 'true');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.locator('[data-pos-handheld="true"]')).toBeVisible();
    await expect(page.locator('[data-pos-rapid-entry="true"]')).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'Rapid Entry' })).toHaveCount(0);
    guard.assertClean();
  });
});
