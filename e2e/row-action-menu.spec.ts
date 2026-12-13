import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

async function createAsset(request: APIRequestContext): Promise<string> {
  const assetCode = 'FA-' + crypto.randomUUID().slice(0, 7).toUpperCase();

  await enableModulesForE2e(request);
  const { today } = await (await request.get('/api/manufacturing/overview')).json() as { today: string };
  const res = await request.post('/api/fixed-assets', {
    headers: { 'Idempotency-Key': crypto.randomUUID() },
    data: { assetCode, name: 'Counter scale', acquisitionDate: today, costMajor: '1500', usefulLifeMonths: 12, depreciationMethod: 'slm', capitalizeInLedger: false },
  });

  expect(res.status(), await res.text()).toBe(201);

  return assetCode;
}

async function expectDialogOwnsFocus(page: Page) {
  const dialog = page.getByRole('dialog');

  await expect(dialog.getByRole('heading').first()).toBeVisible();
  await expect.poll(() => dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Tab');
  await expect.poll(() => dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
}

test.describe('Row action menu opening a dialog', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('hands focus to the dialog by mouse and keyboard and returns it on Escape', async ({ page, request }) => {
    const guard = attachBrowserErrorGuards(page);
    const assetCode = await createAsset(request);

    await page.goto('/accounts/fixed-assets');
    await page.getByRole('searchbox', { name: 'Search' }).fill(assetCode);
    const trigger = page.getByRole('row').filter({ hasText: assetCode }).getByRole('button', { name: 'Actions' });

    await trigger.click();
    await page.getByRole('menuitem', { name: 'Dispose', exact: true }).click();
    await expectDialogOwnsFocus(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('End');
    await expect(page.getByRole('menuitem', { name: 'Dispose', exact: true })).toHaveAttribute('data-focus', '');
    await page.keyboard.press('Enter');
    await expectDialogOwnsFocus(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(trigger).toBeFocused();
    guard.assertClean();
  });
});
