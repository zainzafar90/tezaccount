import { expect, test, type Page } from '@playwright/test';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

async function holdPosCode(page: Page): Promise<() => void> {
  let release = () => undefined as void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  await page.route((url) => url.pathname.includes('/assets/pos-page-'), async (route) => {
    await gate;
    await route.continue();
  });

  return release;
}

test.describe('POS loading skeleton', () => {
  test.beforeAll(async ({ request }) => {
    await enableModulesForE2e(request);
  });

  test('on a desktop it shows the product grid and cart column where the real ones land', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    const release = await holdPosCode(page);

    await page.goto('/pos');
    await expect(page.getByRole('status').filter({ hasText: 'Loading view...' })).toBeAttached();
    const skeletonCart = page.locator('[data-pos-skeleton-cart="true"]');

    await expect(page.locator('[data-pos-skeleton-layout="workstation"]')).toBeVisible();
    await expect(page.locator('[data-pos-skeleton-layout="handheld"]')).toBeHidden();
    const skeletonBox = await skeletonCart.boundingBox();

    release();
    const cart = page.locator('[data-pos-cart-layout="workstation"]');

    await expect(cart).toBeVisible();
    const cartBox = await cart.boundingBox();

    if (!skeletonBox || !cartBox) {
      throw new Error('Both the loading view and the cart must have a visible layout');
    }

    expect(Math.abs(skeletonBox.x - cartBox.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(skeletonBox.width - cartBox.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(skeletonBox.height - cartBox.height)).toBeLessThanOrEqual(4);
    guard.assertClean();
  });

  test('on a phone it shows search and the cart card, never a product grid', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.setViewportSize({ width: 390, height: 844 });
    const release = await holdPosCode(page);

    await page.goto('/pos');
    await expect(page.getByRole('status').filter({ hasText: 'Loading view...' })).toBeAttached();
    await expect(page.locator('[data-pos-skeleton-layout="handheld"]')).toBeVisible();
    await expect(page.locator('[data-pos-skeleton-layout="workstation"]')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    release();
    await expect(page.locator('[data-pos-cart-layout="handheld"]')).toBeVisible();
    guard.assertClean();
  });
});
