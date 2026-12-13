import { expect, test } from '@playwright/test';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

test.describe('Medusa UX overhaul invariants', () => {
  test.beforeAll(async ({ request }) => {
    await enableModulesForE2e(request);
  });

  test('1. Cmd+K command palette scrolls active item into view past the fold', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.keyboard.press('Control+KeyK');

    const listbox = page.getByRole('listbox');

    await expect(listbox).toBeVisible();

    for (let i = 0; i < 14; i += 1) {
      await page.keyboard.press('ArrowDown');
    }

    const geometry = await page.evaluate(() => {
      const list = document.querySelector('[role="listbox"]');
      const selected = list?.querySelector('[aria-selected="true"]');

      if (!list || !selected) {
        return null;
      }

      const l = list.getBoundingClientRect();
      const s = selected.getBoundingClientRect();

      return { scrollTop: list.scrollTop, listTop: l.top, listBottom: l.bottom, optTop: s.top, optBottom: s.bottom };
    });

    expect(geometry).not.toBeNull();
    expect(geometry?.scrollTop ?? 0).toBeGreaterThan(0);
    expect(geometry?.optTop ?? 0).toBeGreaterThanOrEqual((geometry?.listTop ?? 0) - 2);
    expect(geometry?.optBottom ?? 0).toBeLessThanOrEqual((geometry?.listBottom ?? 0) + 2);

    await page.keyboard.press('Escape');
    await expect(listbox).toBeHidden();
    guard.assertClean();
  });

  test('2. Pinned sidebar Settings switches into Settings sidebar and returns cleanly', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/sales/invoices');

    const settingsBtn = page.locator('[data-sidebar-settings="true"]');

    await expect(settingsBtn).toBeVisible();
    await settingsBtn.click();
    await expect(page).toHaveURL(/\/settings/);
    await expect(page.locator('[data-settings-back="true"]')).toBeVisible();

    await page.getByRole('button', { name: /Users & Roles/i }).click();
    await expect(page).toHaveURL(/settingsTab=users-roles/);

    await page.locator('[data-settings-back="true"]').click();
    await expect(page).toHaveURL(/\/sales\/invoices/);
    await expect(page.locator('[data-sidebar-settings="true"]')).toBeVisible();
    guard.assertClean();
  });

  test('3. Receipts and Invoices tables keep zero column shift across sorts and clean ⋯ actions', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/sales/receipts');

    const headers = page.locator('table thead th');

    await expect(headers.first()).toBeVisible();

    const measureHeaders = async () => page.evaluate(() =>
      Array.from(document.querySelectorAll('table thead th')).map((el) => {
        const r = el.getBoundingClientRect();

        return { x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height), clipped: el.scrollWidth > el.clientWidth + 2 };
      })
    );

    const before = await measureHeaders();

    for (const h of before) {
      expect(h.h).toBeLessThanOrEqual(48);
      expect(h.clipped).toBe(false);
    }

    const sortBtn = page.locator('table thead th button').nth(2);

    await expect(sortBtn).toBeVisible();
    await sortBtn.click();
    await page.waitForTimeout(250);
    const after = await measureHeaders();

    expect(after.length).toBe(before.length);
    for (let i = 0; i < before.length; i += 1) {
      expect(Math.abs((after[i]?.x ?? 0) - (before[i]?.x ?? 0))).toBeLessThanOrEqual(2);
      expect(Math.abs((after[i]?.w ?? 0) - (before[i]?.w ?? 0))).toBeLessThanOrEqual(2);
    }

    await page.goto('/sales/invoices');
    const moreBtn = page.locator('table tbody tr').first().getByRole('button', { name: /Actions|More/i });

    await expect(moreBtn).toBeVisible();
    await moreBtn.click();
    await expect(page.getByRole('menuitem').first()).toBeVisible();
    await page.keyboard.press('Escape');

    guard.assertClean();
  });

  test('4. Logging a Warranty Claim immediately appears on Returns & Claims -> Warranty Claims tab', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/sales/returns');

    await expect(page.locator('[data-returns-tab="returns"]')).toBeVisible();
    await expect(page.locator('[data-returns-tab="claims"]')).toBeVisible();

    await page.getByRole('button', { name: /Return \/ Claim/i }).click();
    const dialog = page.getByRole('dialog');
    const searchInput = dialog.getByPlaceholder(/Search product, SKU/i);

    await expect(searchInput).toBeVisible();
    await searchInput.fill('SI-');

    const lineRow = dialog.locator('button').filter({ hasText: /SI-/ }).first();

    await expect(lineRow).toBeVisible();
    await lineRow.click();

    await dialog.getByText(/Warranty Claim \(Defective\)/i).click();

    const [claimRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/claims') && r.request().method() === 'POST'),
      dialog.getByRole('button', { name: /Post Warranty Claim/i }).click(),
    ]);

    expect(claimRes.status()).toBe(201);
    const { claimNumber } = (await claimRes.json()) as { claimNumber: string };

    await expect(page.locator('[data-returns-tab="claims"]')).toHaveAttribute('aria-selected', 'true');
    const claimRow = page.locator(`[data-claim-row="${claimNumber}"]`);

    await expect(claimRow).toBeVisible();
    const rmaBox = await claimRow.locator('td').nth(5).locator('span').first().boundingBox();
    const actBox = await claimRow.getByRole('button', { name: /Actions/i }).boundingBox();

    expect((rmaBox?.x ?? 0) + (rmaBox?.width ?? 0)).toBeLessThanOrEqual((actBox?.x ?? 9999) + 1);

    await page.reload();
    await expect(claimRow).toBeVisible();
    guard.assertClean();
  });

  test('5. POS Rapid Entry search -> Enter -> Qty -> Tab -> next row search open + checkout', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pos');

    const search = page.locator('[data-pos-search="true"]');

    await expect(page.locator('[data-pos-rapid-panel="true"]')).toBeVisible();
    await expect(search).toBeFocused();
    await expect(page.locator('[data-pos-search-dropdown="true"] [role="option"]').first()).toBeVisible();

    await page.keyboard.press('Enter');
    const firstQty = page.locator('[data-pos-line-qty]').first();

    await expect(firstQty).toBeVisible();
    await expect(firstQty).toBeFocused();

    await page.keyboard.type('2');
    await expect(firstQty).toHaveValue('2');

    await page.keyboard.press('Tab');
    if (await page.locator('[data-pos-line-rate]').count()) {
      await page.keyboard.press('Tab');
    }

    await expect(search).toBeFocused();
    await expect(page.locator('[data-pos-search-dropdown="true"]')).toBeVisible();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-pos-rapid-row]')).toHaveCount(2);
    await expect(page.getByRole('button', { name: /Complete Sale/i }).first()).toBeEnabled();

    const [checkoutRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/pos/checkout') && r.request().method() === 'POST'),
      page.keyboard.press('Shift+Enter'),
    ]);

    expect(checkoutRes.status()).toBe(201);
    await expect(page.locator('[data-pos-receipt-dialog="true"]')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-pos-rapid-row]')).toHaveCount(0);
    await expect(search).toBeFocused();

    await page.locator('[data-pos-mode-btn="catalog"]').click();
    await expect(page.locator('[data-pos-product-id]').first()).toBeVisible();
    await page.locator('[data-pos-mode-btn="rapid"]').click();
    await expect(page.locator('[data-pos-rapid-panel="true"]')).toBeVisible();
    guard.assertClean();
  });
});
