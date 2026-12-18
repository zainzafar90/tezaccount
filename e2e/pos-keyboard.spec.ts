import { expect, test } from '@playwright/test';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

test.describe('POS real-world keyboard selling', () => {
  test.beforeAll(async ({ request }) => {
    await enableModulesForE2e(request);
  });

  test('1. ?, 2D grid arrows, mouse+keyboard mix, type-anywhere-to-search, and Shift+Enter cash sale', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pos');
    await page.locator('[data-pos-mode-btn="catalog"]').click();

    const search = page.locator('[data-pos-search="true"]');
    const tiles = page.locator('[data-pos-product-id]');

    await expect(tiles.first()).toBeVisible();
    await expect(search).toBeFocused();

    await page.keyboard.press('?');
    await expect(page.locator('[data-pos-shortcuts-popover="true"]')).toBeVisible();
    await expect(search).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-pos-shortcuts-popover="true"]')).toBeHidden();
    await expect(search).toBeFocused();

    await expect(tiles.nth(0)).toHaveAttribute('data-pos-highlighted', '1');
    await page.keyboard.press('ArrowRight');
    await expect(tiles.nth(1)).toHaveAttribute('data-pos-highlighted', '1');
    await page.keyboard.press('ArrowDown');
    await expect(tiles.nth(3)).toHaveAttribute('data-pos-highlighted', '1');
    await page.keyboard.press('ArrowLeft');
    await expect(tiles.nth(2)).toHaveAttribute('data-pos-highlighted', '1');
    await page.keyboard.press('ArrowUp');
    await expect(tiles.nth(0)).toHaveAttribute('data-pos-highlighted', '1');

    await page.keyboard.press('Enter');
    await expect(tiles.nth(0).locator('[data-pos-qty-badge]')).toHaveText('×1');
    await page.keyboard.press('+');
    await expect(tiles.nth(0).locator('[data-pos-qty-badge]')).toHaveText('×2');
    await page.keyboard.press('-');
    await expect(tiles.nth(0).locator('[data-pos-qty-badge]')).toHaveText('×1');

    await tiles.nth(1).click();
    await expect(search).toBeFocused();
    await page.keyboard.press('+');
    await expect(tiles.nth(1).locator('[data-pos-qty-badge]')).toHaveText('×2');

    const firstSku = (await tiles.nth(0).locator('p .font-mono-num').first().innerText()).trim();

    await page.locator('h1').click();
    await expect(search).not.toBeFocused();
    await page.keyboard.type(`2*${firstSku}`);
    await expect(search).toBeFocused();
    await expect(search).toHaveValue(`2*${firstSku}`);
    await page.keyboard.press('Enter');
    await expect(tiles.nth(0).locator('[data-pos-qty-badge]')).toHaveText('×3');
    await expect(search).toHaveValue('');

    await page.keyboard.press('Alt+KeyP');
    const tenderInput = page.getByLabel(/Amount Received/i);

    await expect(tenderInput).toBeFocused();
    await page.keyboard.type('100000');
    await expect(page.locator('[data-pos-change-due="true"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(search).toBeFocused();

    const discountInput = page.getByLabel(/Counter Discount/i);

    await discountInput.focus();
    await page.keyboard.type('100');
    await page.keyboard.press('Escape');
    await expect(search).toBeFocused();
    await expect(page.locator('[data-pos-checkout-btn="true"]')).toBeEnabled();

    const [checkoutRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/pos/checkout') && r.request().method() === 'POST'),
      page.keyboard.press('Shift+Enter'),
    ]);

    expect(checkoutRes.status()).toBe(201);
    await expect(page.locator('[data-pos-receipt-dialog="true"]')).toBeVisible();
    await expect(page.locator('[data-pos-new-sale="true"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(search).toBeFocused();
    guard.assertClean();
  });

  test('2. Alt+M switches to Credit + focuses customer, Alt+C picks customer, Alt+X clears cart, Tab skips tiles', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pos');
    await page.locator('[data-pos-mode-btn="catalog"]').click();

    const search = page.locator('[data-pos-search="true"]');
    const tiles = page.locator('[data-pos-product-id]');

    await expect(tiles.first()).toBeVisible();
    await page.keyboard.press('Tab');
    const focusedInsideGrid = await page.evaluate(() => Boolean(document.activeElement?.closest('[data-pos-catalog-scroll="true"]')));

    expect(focusedInsideGrid).toBe(false);

    await page.keyboard.press('Control+/');
    await expect(search).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(tiles.first().locator('[data-pos-qty-badge]')).toHaveText('×1');

    await page.keyboard.press('Alt+KeyX');
    await expect(page.locator('[data-pos-empty-cart="true"]')).toBeVisible();
    await expect(search).toBeFocused();

    await page.keyboard.press('Enter');
    await page.keyboard.press('Alt+KeyM');
    await expect(page.getByRole('radio', { name: /^Credit$/ })).toHaveAttribute('aria-checked', 'true');
    const customerInput = page.locator('#pos-customer-input');

    await expect(customerInput).toBeFocused();
    const customerOption = page.getByRole('option', { name: /Bismillah|Bilal|Khan|Mobile|Tech|Traders/i }).first();

    await expect(customerOption).toBeVisible();
    await customerOption.click();
    await expect(page.locator('[data-pos-checkout-btn="true"]')).toBeEnabled();

    const [creditRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/pos/checkout') && r.request().method() === 'POST'),
      page.keyboard.press('Control+Enter'),
    ]);

    expect(creditRes.status()).toBe(201);
    await expect(page.locator('[data-pos-receipt-dialog="true"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-pos-receipt-dialog="true"]')).toBeHidden();
    await expect(customerInput).toHaveValue('');
    await expect(page.getByRole('radio', { name: /^Cash$/ })).toHaveAttribute('aria-checked', 'true');
    await expect(search).toBeFocused();
    guard.assertClean();
  });

  test('deducts queued offline sale stock immediately while offline and stays disabled after reconnect sync', async ({ page, request }) => {
    const guard = attachBrowserErrorGuards(page);
    const code = `OFFSTK-${Date.now().toString(36).toUpperCase()}`;
    const created = await request.post('/api/masters/products', {
      data: { code, name: `Offline Flex ${code}`, salePriceMajor: '450', purchaseCostMajor: '150' },
    });

    expect(created.status(), await created.text()).toBe(201);
    const productId = (await created.json()).product.id as string;
    const stocked = await request.post('/api/inventory/adjustments', {
      headers: { 'Idempotency-Key': `offstk-${code}` },
      data: { productId, direction: 'in', qty: 1, date: new Date().toISOString().slice(0, 10), unitCostMajor: '150' },
    });

    expect(stocked.status(), await stocked.text()).toBe(201);

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/pos');
    await page.locator('[data-pos-mode-btn="catalog"]').click();
    const search = page.locator('[data-pos-search="true"]');
    const tile = page.locator(`[data-pos-product-id="${productId}"]`);

    await search.fill(code);
    await expect(tile).toBeEnabled();
    await expect(tile).toContainText('1 in stock');

    await page.context().setOffline(true);
    await tile.click();
    await page.locator('[data-pos-checkout-btn="true"]').click();
    await expect(page.getByRole('button', { name: /Sync Queue \(1\)/ })).toBeVisible();

    /* While still offline, the last unit is reserved and the card is immediately disabled */
    await search.fill(code);
    await expect(tile).toBeVisible();
    await expect(tile).toBeDisabled();
    await expect(tile).toHaveAttribute('data-pos-out-of-stock', '1');
    await expect(tile).toContainText('Out of stock');

    await page.context().setOffline(false);
    await expect(page.getByRole('button', { name: /Sync Queue/ })).toHaveCount(0);
    await search.fill(code);
    await expect(tile).toBeDisabled();
    await expect(tile).toContainText('Out of stock');
    guard.assertClean();
  });
});
