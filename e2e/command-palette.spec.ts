import { expect, test, type Page } from '@playwright/test';
import { attachBrowserErrorGuards } from './e2e-helpers.js';
import { openSidebarSearch } from './settings-nav-helpers.js';

async function expectFocusInside(page: Page, presses: number): Promise<void> {
  const dialog = page.getByRole('dialog');

  for (let i = 0; i < presses; i++) {
    await page.keyboard.press('Tab');
    await expect.poll(() => dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  }
}

test.describe('Command palette', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('keeps the active option in view and traps focus', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);
    const input = page.getByRole('combobox', { name: 'Quick jump command palette' });
    const options = page.getByRole('option');

    await page.goto('/');
    await expect(page.locator('[data-sidebar-group="sales"]')).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(input).toBeFocused();
    expect(await options.count()).toBeGreaterThan(12);

    await input.press('End');
    await expect(options.last()).toHaveAttribute('aria-selected', 'true');
    await expect(options.last()).toBeInViewport();
    await expect(input).toHaveAttribute('aria-activedescendant', (await options.last().getAttribute('id')) ?? '');

    await input.press('ArrowDown');
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');
    await expect(options.first()).toBeInViewport();

    for (let i = 0; i < 14; i++) {
      await input.press('ArrowDown');
    }

    await expect(options.nth(14)).toHaveAttribute('aria-selected', 'true');
    await expect(options.nth(14)).toBeInViewport();

    await expectFocusInside(page, 4);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    guard.assertClean();
  });
});

test.describe('Command palette from the mobile drawer', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('closes the drawer, focuses the search and stays contained', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);
    const input = page.getByRole('combobox', { name: 'Quick jump command palette' });

    await page.goto('/');
    await openSidebarSearch(page);
    await expect(input).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(1);

    await input.fill('customer ledger');
    await input.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(/\/khata/);
    guard.assertClean();
  });
});
