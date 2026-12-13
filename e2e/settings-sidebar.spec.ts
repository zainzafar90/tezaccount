import { expect, test } from '@playwright/test';
import { attachBrowserErrorGuards } from './e2e-helpers.js';
import { enterSettings, leaveSettings, pickSettingsLink } from './settings-nav-helpers.js';

for (const width of [1440, 390]) {
  test.describe('Settings sidebar at ' + width, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 900 } });

    test('walks grouped links and returns to the exact previous route and query', async ({ page }) => {
      const guard = attachBrowserErrorGuards(page);

      await page.goto('/khata?q=ali&zero=1');
      await expect(page.getByRole('heading').first()).toBeVisible();
      await enterSettings(page);
      await expect(page.getByRole('link', { name: 'Khata' })).toHaveCount(0);

      await pickSettingsLink(page, 'Lock Dates');
      await expect(page).toHaveURL(/settingsTab=lock-dates/);
      await pickSettingsLink(page, 'Bank & Cash Accounts');
      await expect(page).toHaveURL(/settingsTab=bank-accounts/);

      await leaveSettings(page);
      await expect(page).toHaveURL(/\/khata\?q=ali&zero=1$/);
      await expect(page.locator('[data-settings-sidebar="true"]')).toHaveCount(0);
      guard.assertClean();
    });

    test('a cold settings visit falls back to the dashboard', async ({ page }) => {
      const guard = attachBrowserErrorGuards(page);

      await page.goto('/settings?settingsTab=columns');
      await page.evaluate(() => sessionStorage.clear());
      await leaveSettings(page);
      await expect(page).toHaveURL(/\/$/);
      guard.assertClean();
    });
  });
}
