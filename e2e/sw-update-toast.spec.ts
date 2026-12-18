import { expect, test } from '@playwright/test';
import { attachBrowserErrorGuards } from './e2e-helpers.js';

test('Service Worker update shows dismissible reload toast without auto-reloading', async ({ page }) => {
  const guard = attachBrowserErrorGuards(page);

  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('A new version is available')).toHaveCount(0);

  await page.evaluate(async () => {
    document.documentElement.dataset.swStayMarker = 'active-session';
    await navigator.serviceWorker.register('/sw.js?v=2', { scope: '/', updateViaCache: 'none' });
  });

  const toastHeading = page.getByText('A new version is available');
  const reloadBtn = page.getByRole('button', { name: 'Reload', exact: true });
  const laterBtn = page.getByRole('button', { name: 'Later', exact: true });

  await expect(toastHeading).toBeVisible();
  await expect(reloadBtn).toBeVisible();
  await expect(laterBtn).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-sw-stay-marker', 'active-session');

  await laterBtn.click();
  await expect(toastHeading).toHaveCount(0);

  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js?v=3', { scope: '/', updateViaCache: 'none' });
  });

  await expect(toastHeading).toBeVisible();

  const reloaded = page.waitForEvent('load');

  await reloadBtn.click();
  await reloaded;
  await page.waitForLoadState('networkidle');
  await expect(page.locator('html')).not.toHaveAttribute('data-sw-stay-marker', 'active-session');
  guard.assertClean();
});
