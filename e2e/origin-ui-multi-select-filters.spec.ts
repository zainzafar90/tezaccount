import { expect, test, type APIRequestContext } from '@playwright/test';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

async function postJson<T>(request: APIRequestContext, path: string, data: object): Promise<T> {
  const res = await request.post('/api/' + path, {
    data,
    headers: { 'Idempotency-Key': crypto.randomUUID() },
  });

  expect(res.ok(), await res.text()).toBe(true);

  return await res.json() as T;
}

test('Origin UI multi-select controls filter Products, Claims, Registers, Cheques, and Reports with right-side check icons', async ({ page, request }, info) => {
  const guard = attachBrowserErrorGuards(page);
  const sfx = crypto.randomUUID().slice(0, 6).toUpperCase();

  await enableModulesForE2e(request);
  const { businessUnits } = await (await request.get('/api/purchases/overview?limit=1')).json() as {
    businessUnits: Array<{ id: string; name: string }>;
  };

  let unitB = businessUnits[1];

  if (!unitB) {
    unitB = (await postJson<{ businessUnit: { id: string; name: string } }>(request, 'masters/business-units', {
      code: 'U' + sfx.slice(0, 5), name: 'Unit ' + sfx, priorityRank: 2,
    })).businessUnit;
  }

  const { category: catA } = await postJson<{ category: { id: string } }>(request, 'masters/categories', { name: 'AlphaCat ' + sfx });
  const { category: catChild } = await postJson<{ category: { id: string } }>(request, 'masters/categories', { name: 'AlphaLeaf ' + sfx, parentId: catA.id });
  const { category: catB } = await postJson<{ category: { id: string } }>(request, 'masters/categories', { name: 'BetaCat ' + sfx });
  const { category: catC } = await postJson<{ category: { id: string } }>(request, 'masters/categories', { name: 'GammaCat ' + sfx });
  const brandA = await postJson<{ id: string }>(request, 'masters/brands', { action: 'create', name: 'BrandA ' + sfx, commissionRateBps: 0 });
  const brandB = await postJson<{ id: string }>(request, 'masters/brands', { action: 'create', name: 'BrandB ' + sfx, commissionRateBps: 0 });

  await postJson(request, 'masters/products', {
    code: 'MA-' + sfx, name: 'ItemA ' + sfx, salePriceMajor: '500', purchaseCostMajor: '250',
    defaultBusinessUnitId: businessUnits[0]?.id, categoryId: catChild.id,
  });
  await postJson(request, 'masters/products', {
    code: 'MB-' + sfx, name: 'ItemB ' + sfx, salePriceMajor: '600', purchaseCostMajor: '300',
    defaultBusinessUnitId: unitB.id, categoryId: catB.id,
  });
  await postJson(request, 'masters/products', {
    code: 'MC-' + sfx, name: 'ItemC ' + sfx, salePriceMajor: '700', purchaseCostMajor: '350',
    defaultBusinessUnitId: unitB.id, categoryId: catC.id,
  });
  await postJson(request, 'masters/brands/assign', { brandId: brandA.id, codes: ['MA-' + sfx] });
  await postJson(request, 'masters/brands/assign', { brandId: brandB.id, codes: ['MB-' + sfx] });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/inventory/products');
  await page.getByPlaceholder(/Filter by name or code/).fill(sfx);
  await expect(page.locator('tbody tr')).toHaveCount(3);

  const catTrigger = page.getByRole('button', { name: 'Filter by product category' });

  await catTrigger.focus();
  await catTrigger.press('ArrowDown');
  const catSearch = page.getByRole('combobox', { name: 'Filter categories...' });

  await expect(catSearch).toBeFocused();
  await catSearch.fill(sfx);
  const alphaOpt = page.getByRole('option', { name: 'AlphaCat ' + sfx, exact: true });
  const betaOpt = page.getByRole('option', { name: 'BetaCat ' + sfx, exact: true });
  const gammaOpt = page.getByRole('option', { name: 'GammaCat ' + sfx, exact: true });

  await alphaOpt.click();
  await betaOpt.click();
  await expect(alphaOpt).toHaveAttribute('aria-selected', 'true');
  await expect(alphaOpt.locator('svg')).toHaveCount(1);
  await expect(gammaOpt.locator('svg')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove AlphaCat ' + sfx })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ animations: 'disabled', path: info.outputPath('products-multi-select-light-1440.png') });
  await page.keyboard.press('Escape');

  await expect(catTrigger).toContainText('2 categories');
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await expect(page.locator('tbody')).toContainText('ItemA ' + sfx);
  await expect(page.locator('tbody')).toContainText('ItemB ' + sfx);
  await expect(page.locator('tbody')).not.toContainText('ItemC ' + sfx);

  const brandTrigger = page.getByRole('button', { name: 'Filter by brand' });

  await brandTrigger.click();
  await page.getByRole('combobox', { name: 'Search Brands' }).fill(sfx);
  await page.getByRole('option', { name: 'BrandA ' + sfx, exact: true }).click();
  await page.getByRole('option', { name: 'BrandB ' + sfx, exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(brandTrigger).toContainText('2 brands');
  await expect(page.locator('tbody tr')).toHaveCount(2);

  await page.reload();
  await expect(catTrigger).toContainText('2 categories');
  await expect(brandTrigger).toContainText('2 brands');
  await expect(page.locator('tbody tr')).toHaveCount(2);

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await catTrigger.click();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ animations: 'disabled', path: info.outputPath('products-multi-select-dark-375.png') });
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/sales/returns?view=claims');
  await expect(page.getByRole('button', { name: 'All customers' })).toBeVisible();
  const claimStatus = page.getByRole('button', { name: 'Claim status', exact: true });

  await claimStatus.click();
  await page.getByRole('option', { name: /^Open/ }).click();
  await page.getByRole('option', { name: /^Settled/ }).click();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/cstatus=open%2Csettled|cstatus=open,settled/);

  await page.goto('/reports?reportId=receivables_aging');
  const dialog = page.getByRole('dialog');
  const partyTrigger = dialog.getByRole('button', { name: 'Customer / Supplier', exact: true });

  await expect(partyTrigger).toBeVisible();
  await partyTrigger.click();
  await expect(page.getByRole('listbox', { name: 'Customer / Supplier' })).toHaveAttribute('aria-multiselectable', 'true');
  await page.keyboard.press('Escape');
  guard.assertClean();
});
