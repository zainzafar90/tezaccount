import { expect, test } from '@playwright/test';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

test.describe('POS rapid entry guards', () => {
  test.beforeAll(async ({ request }) => {
    await enableModulesForE2e(request);
  });

  test('retains invalid rapid quantities with inline error, clears search multiplier on Alt+X, and blocks IME Enter in discount', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);
    let checkouts = 0;

    page.on('request', (req) => {
      if (req.url().includes('/api/pos/checkout') && req.method() === 'POST') {
        checkouts += 1;
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pos');
    const search = page.locator('[data-pos-search="true"]');

    await search.click();
    await page.locator('#pos-rapid-search-listbox [role="option"]').first().click();

    const qtyInput = page.locator('[data-pos-line-qty]').first();
    const checkoutBtn = page.locator('[data-pos-checkout-btn="true"]');

    await expect(qtyInput).toBeVisible();
    await expect(checkoutBtn).toBeEnabled();

    await qtyInput.fill('1.5');
    await expect(qtyInput).toHaveValue('1.5');
    await expect(qtyInput).toHaveAttribute('aria-invalid', 'true');
    await expect(checkoutBtn).toBeDisabled();

    await qtyInput.fill('100000');
    await expect(qtyInput).toHaveValue('100000');
    await expect(qtyInput).toHaveAttribute('aria-invalid', 'true');
    await expect(checkoutBtn).toBeDisabled();

    /* Resizing into handheld layout must keep checkout blocked until invalid qty is resolved */
    await page.setViewportSize({ width: 700, height: 900 });
    await expect(page.locator('[data-pos-handheld="true"]')).toBeVisible();
    await expect(checkoutBtn).toBeDisabled();

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(qtyInput).toHaveValue('100000');
    await expect(qtyInput).toHaveAttribute('aria-invalid', 'true');
    await expect(checkoutBtn).toBeDisabled();

    await qtyInput.fill('2');
    await expect(qtyInput).toHaveAttribute('aria-invalid', 'false');
    await expect(checkoutBtn).toBeEnabled();

    const discountInput = page.getByLabel('Counter Discount');

    await discountInput.focus();
    await discountInput.evaluate((el) => {
      const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true });

      Object.defineProperty(ev, 'keyCode', { value: 229 });
      el.dispatchEvent(ev);
    });
    await page.waitForTimeout(300);
    expect(checkouts).toBe(0);

    await search.click();
    await search.fill('5*');
    await page.keyboard.press('Alt+x');
    await expect(search).toHaveValue('');

    await search.click();
    await page.locator('#pos-rapid-search-listbox [role="option"]').first().click();
    await expect(page.locator('[data-pos-line-qty]').first()).toHaveValue('1');
    guard.assertClean();
  });

  test('preserves pending rate edit across a delayed same-product scan and blocks overflow rates', async ({ page, request }) => {
    const guard = attachBrowserErrorGuards(page);
    const prodRes = await request.get('/api/masters/search?type=products&q=&limit=5&posSellable=true');
    const prodData = (await prodRes.json()) as { items: Array<{ id: string; code: string; name: string }> };
    const firstProd = prodData.items[0];

    expect(firstProd?.code).toBeTruthy();

    let checkouts = 0;
    let releaseDelayed: (() => void) | null = null;
    let delayNext = false;

    page.on('request', (req) => {
      if (req.url().includes('/api/pos/checkout') && req.method() === 'POST') {
        checkouts += 1;
      }
    });
    const syncGate = Promise.withResolvers<void>();

    await page.route('**/api/masters/sync*type=products*', async (route) => {
      await syncGate.promise;
      await route.continue();
    });
    await page.route('**/api/masters/search*type=products*', async (route) => {
      if (delayNext) {
        delayNext = false;
        await new Promise<void>((resolve) => {
          releaseDelayed = resolve;
        });
      }

      await route.continue();
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pos');
    const search = page.locator('[data-pos-search="true"]');

    await search.click();
    const firstOpt = page.locator('#pos-rapid-search-listbox [role="option"]').filter({ hasText: firstProd.code }).first();

    await expect(firstOpt).toBeVisible();
    await firstOpt.click();
    const qtyInput = page.locator(`[data-pos-line-qty="${firstProd.id}"]`);
    const rateInput = page.locator(`[data-pos-line-rate="${firstProd.id}"]`);
    const checkoutBtn = page.locator('[data-pos-checkout-btn="true"]');

    await expect(qtyInput).toHaveValue('1');
    delayNext = true;
    await search.click();
    await search.fill(firstProd.code);
    await search.press('Enter');

    /* Typing a new search B and pressing Escape clears B without cancelling the submitted scan */
    await search.fill('UNSUBMITTED');
    await search.press('Escape');
    await expect(search).toHaveValue('');

    await rateInput.fill('.50');
    await expect(rateInput).toBeFocused();
    await expect(checkoutBtn).toBeDisabled();

    if (releaseDelayed) {
      (releaseDelayed as () => void)();
    }

    syncGate.resolve();

    await expect(qtyInput).toHaveValue('2');
    await expect(rateInput).toHaveValue('.50');
    await expect(checkoutBtn).toBeDisabled();
    await page.keyboard.press('F9');
    await page.waitForTimeout(250);
    expect(checkouts).toBe(0);

    await rateInput.fill('123456789012345678');
    await expect(rateInput).toHaveAttribute('aria-invalid', 'true');
    await expect(checkoutBtn).toBeDisabled();
    guard.assertClean();
  });

  test('suppresses Ctrl+Enter posting while replacing a customer in an open combobox', async ({ page, request }) => {
    const guard = attachBrowserErrorGuards(page);
    const custRes = await request.get('/api/masters/search?type=customers&q=&limit=5');
    const custData = (await custRes.json()) as { items: Array<{ id: string; businessName: string }> };

    expect(custData.items.length).toBeGreaterThanOrEqual(2);
    const [custA, custB] = custData.items;
    let postedCustomerId: string | null = null;
    let postCount = 0;

    page.on('request', (req) => {
      if (req.url().includes('/api/sales/invoices') && req.method() === 'POST' && !req.url().includes('/preview')) {
        postCount += 1;
        postedCustomerId = (req.postDataJSON() as { customerId?: string } | null)?.customerId ?? null;
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/sales/invoices/new');
    const customerCombo = page.getByRole('combobox').first();
    const productCombo = page.getByRole('combobox').nth(1);

    await customerCombo.click();
    await page.getByRole('option', { name: new RegExp(custA.businessName, 'i') }).first().click();
    await productCombo.click();
    await page.getByRole('option').first().click();
    await expect(page.locator('button[name="post"]')).toBeEnabled();

    await customerCombo.click();
    await customerCombo.fill(custB.businessName);
    await expect(page.getByRole('option', { name: new RegExp(custB.businessName, 'i') }).first()).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(300);
    expect(postCount).toBe(0);

    await page.keyboard.press('Enter');
    await expect(customerCombo).toHaveValue(custB.businessName);
    await expect(page.locator('button[name="post"]')).toBeEnabled();
    await page.keyboard.press('Control+Enter');
    await expect.poll(() => postCount).toBe(1);
    expect(postedCustomerId).toBe(custB.id);
    guard.assertClean();
  });
});
