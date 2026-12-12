import { expect, test } from '@playwright/test';
import { attachBrowserErrorGuards } from './e2e-helpers.js';

test('opens the full Reports catalogue and keeps unavailable presets visible without running them', async ({ page }) => {
  const guard = attachBrowserErrorGuards(page);
  const runs: string[] = [];

  page.on('request', request => {
    if (request.url().endsWith('/api/reports/run')) {
      runs.push(request.method());
    }
  });
  await page.route('**/api/reports/catalog', async route => {
    const response = await route.fetch();
    const json = await response.json();

    for (const engine of json.engines) {
      engine.entitled = engine.id !== 'inventory_valuation';
    }

    await route.fulfill({ response, json });
  });
  await page.goto('/reports');
  const inventory = page.getByRole('button', { name: 'Opening Stock', exact: true });

  await expect(inventory).toBeVisible();
  await expect(inventory).toBeDisabled();
  await page.getByRole('button', { name: /Favourites \(/ }).click();
  await page.getByPlaceholder(/Search/i).fill('Opening Stock');
  await expect(inventory).toBeVisible();
  await expect(inventory).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.getByRole('button', { name: 'All Reports', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(runs).toEqual([]);
  guard.assertClean();
});
