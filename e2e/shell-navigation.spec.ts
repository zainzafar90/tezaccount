import { expect, test } from '@playwright/test';
import { attachBrowserErrorGuards } from './e2e-helpers.js';

for (const width of [1440, 390]) {
  test('Settings returns to the full register URL and overlays retain focus at ' + width, async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);
    const mobile = width === 390;
    const original = '/sales/receipts?q=Cash&sortBy=customer&sortDir=desc&extra=a%20b';
    const openDrawer = async () => {
      if (mobile) {
        await page.getByRole('button', { name: 'Open navigation' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
      }
    };

    await page.setViewportSize({ width, height: mobile ? 844 : 900 });
    await page.goto(original);
    await openDrawer();
    await page.getByRole('button', { name: 'Open Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await openDrawer();
    await page.getByRole('button', { name: 'Columns Management', exact: true }).click();
    await expect(page).toHaveURL(/settingsTab=columns/);
    await page.reload();
    await openDrawer();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page).toHaveURL(original);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog');
    const input = dialog.getByRole('combobox');

    await expect(input).toBeFocused();
    await input.press('ArrowUp');
    await expect(dialog.getByRole('option').last()).toBeInViewport({ ratio: 0.99 });
    await input.press('ArrowDown');
    await expect(dialog.getByRole('option').first()).toBeInViewport({ ratio: 0.99 });
    await input.press('Tab');
    await expect(input).toBeFocused();
    await input.press('Escape');
    await expect(dialog).toHaveCount(0);

    if (mobile) {
      await openDrawer();
      await page.keyboard.press('Shift+Tab');
      await expect(dialog.locator(':focus')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await page.locator('nav').getByRole('button', { name: 'New', exact: true }).click();
      await expect(dialog.locator(':focus')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    }

    guard.assertClean();
  });
}

test('the receipt ellipsis menu escapes its scroll container and restores keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/sales/receipts');
  const trigger = page.locator('tbody').getByRole('button', { name: 'Actions' }).first();

  await trigger.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'PDF' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});
