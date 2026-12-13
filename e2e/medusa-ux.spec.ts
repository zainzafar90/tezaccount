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

  test('2. Pinned sidebar Settings restores complete route filters and query params', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);
    const filteredUrl = '/sales/invoices?dateFrom=2026-10-01&statusFilter=open&sortBy=total&q=cable';

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(filteredUrl);
    const settingsBtn = page.locator('[data-sidebar-settings="true"]');

    await expect(settingsBtn).toBeVisible();
    await settingsBtn.click();
    await expect(page).toHaveURL(/\/settings/);
    await page.getByRole('button', { name: /Users & Roles/i }).click();
    await expect(page).toHaveURL(/settingsTab=users-roles/);
    await page.locator('[data-settings-back="true"]').click();
    await expect(page).toHaveURL(/\/sales\/invoices\?/);
    const restored = new URL(page.url()).searchParams;

    expect(restored.get('dateFrom')).toBe('2026-10-01');
    expect(restored.get('statusFilter')).toBe('open');
    expect(restored.get('sortBy')).toBe('total');
    expect(restored.get('q')).toBe('cable');
    guard.assertClean();
  });

  test('3. Receipts and Invoices keep zero column shift across completed sorts and clean ⋯ actions', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);
    const measureHeaders = () => page.evaluate(() =>
      Array.from(document.querySelectorAll('table thead th')).map((el) => {
        const r = el.getBoundingClientRect();

        return { x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height), clipped: el.scrollWidth > el.clientWidth + 2 };
      })
    );

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/sales/receipts');
    await expect(page.locator('table thead th').first()).toBeVisible();
    const before = await measureHeaders();

    for (const h of before) {
      expect(h.h).toBeLessThanOrEqual(48);
      expect(h.clipped).toBe(false);
    }

    const sortHeader = page.locator('table thead th').nth(1);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/sales/receipts') && r.url().includes('sortBy=customer')),
      sortHeader.locator('button').click(),
    ]);
    await expect(page).toHaveURL(/sortBy=customer/);
    await expect(sortHeader).toHaveAttribute('aria-sort', /ascending|descending/);
    const after = await measureHeaders();

    expect(after.length).toBe(before.length);
    for (let i = 0; i < before.length; i += 1) {
      expect(Math.abs((after[i]?.x ?? 0) - (before[i]?.x ?? 0))).toBeLessThanOrEqual(2);
      expect(Math.abs((after[i]?.w ?? 0) - (before[i]?.w ?? 0))).toBeLessThanOrEqual(2);
    }

    await page.goto('/sales/invoices');
    await expect(page.locator('table thead th').first()).toBeVisible();
    const invBefore = await measureHeaders();

    expect(invBefore.length).toBeGreaterThan(3);
    const invSortTh = page.locator('table thead th').nth(1);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/sales/invoices') && r.url().includes('sortBy=customer')),
      invSortTh.locator('button').click(),
    ]);
    await expect(page).toHaveURL(/sortBy=customer/);
    await expect(invSortTh).toHaveAttribute('aria-sort', /ascending|descending/);
    const invAfter = await measureHeaders();

    expect(invAfter.length).toBe(invBefore.length);
    for (let i = 0; i < invBefore.length; i += 1) {
      expect(Math.abs((invAfter[i]?.w ?? 0) - (invBefore[i]?.w ?? 0))).toBeLessThanOrEqual(2);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/sales/receipts');
    await expect(page.locator('table thead th').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/sales/invoices');
    await expect(page.locator('table tbody tr').first()).toBeVisible();

    const moreBtn = page.locator('table tbody tr').first().getByRole('button', { name: /Actions|More/i });

    await moreBtn.click();
    await expect(page.getByRole('menuitem').first()).toBeVisible();
    await page.keyboard.press('Escape');
    guard.assertClean();
  });

  test('4. Logging a Warranty Claim appears on Returns & Claims -> Warranty Claims tab and deep-links cleanly', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/sales/returns');
    await page.getByRole('button', { name: /Return \/ Claim/i }).click();
    const dialog = page.getByRole('dialog');
    const searchInput = dialog.getByPlaceholder(/Search product, SKU/i);

    await searchInput.fill('SI-');
    await dialog.locator('button').filter({ hasText: /SI-/ }).first().click();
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

    expect(rmaBox).not.toBeNull();
    expect(actBox).not.toBeNull();
    expect((rmaBox as NonNullable<typeof rmaBox>).x + (rmaBox as NonNullable<typeof rmaBox>).width).toBeLessThanOrEqual((actBox as NonNullable<typeof actBox>).x + 1);
    await page.goto(`/sales/returns?view=claims&claim=${encodeURIComponent(claimNumber)}`);
    await expect(claimRow).toBeVisible();
    guard.assertClean();
  });

  test('5. POS Rapid Entry edits qty+rate, blocks shortcuts under Cmd+K, and posts exact payload', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/pos');
    const search = page.locator('[data-pos-search="true"]');

    await expect(search).toBeFocused();
    await expect(page.locator('[data-pos-search-dropdown="true"] [role="option"]').first()).toBeVisible();
    await page.keyboard.press('Enter');
    const firstQty = page.locator('[data-pos-line-qty]').first();

    await expect(firstQty).toBeFocused();
    await page.keyboard.type('2');
    await page.keyboard.press('Tab');
    const firstRate = page.locator('[data-pos-line-rate]').first();

    await expect(firstRate).toBeFocused();
    await page.keyboard.type('1750.50');
    await page.keyboard.press('Tab');
    await expect(search).toBeFocused();

    await page.keyboard.press('Control+KeyK');
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('Alt+KeyX');
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-pos-rapid-row]')).toHaveCount(1);
    await expect(page.getByRole('button', { name: /Complete Sale/i }).first()).toBeEnabled();

    const [checkoutReq, checkoutRes] = await Promise.all([
      page.waitForRequest((r) => r.url().includes('/api/pos/checkout') && r.method() === 'POST'),
      page.waitForResponse((r) => r.url().includes('/api/pos/checkout') && r.request().method() === 'POST'),
      page.keyboard.press('Shift+Enter'),
    ]);
    const sent = checkoutReq.postDataJSON() as { lines: Array<{ qty: number; unitPriceMajor?: string }> };

    expect(checkoutRes.status()).toBe(201);
    expect(sent.lines[0]).toMatchObject({ qty: 2, unitPriceMajor: '1750.50' });
    await expect(page.locator('[data-pos-receipt-dialog="true"]')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-pos-rapid-row]')).toHaveCount(0);
    guard.assertClean();
  });
});
