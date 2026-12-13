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
});
