import { expect, test } from '@playwright/test';
import { buildStrictXlsxBuffer } from '../apps/api/src/modules/reports/ooxml-xlsx.js';
import { attachBrowserErrorGuards } from './e2e-helpers.js';

for (const width of [1440, 375]) {
  test('Product Brand overrides and explicit assignment at ' + width, async ({ page, request }, info) => {
    const guard = attachBrowserErrorGuards(page);
    const suffix = crypto.randomUUID().slice(0, 5);
    const name = 'Northstar ' + suffix;
    const item = 'Notebook ' + suffix;
    const code = 'NB-' + suffix;

    await page.setViewportSize({ width, height: width === 375 ? 820 : 900 });
    await page.emulateMedia({ colorScheme: width === 375 ? 'dark' : 'light' });
    await page.goto('/inventory/products');

    const launch = page.getByRole('button', { name: 'Brands', exact: true });
    const dialog = page.getByRole('dialog');

    await launch.press('Enter');
    await expect(dialog.getByRole('button', { name: 'New Brand' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await launch.click();
    await dialog.getByRole('button', { name: 'New Brand' }).click();

    const save = dialog.getByRole('button', { name: 'Save', exact: true });
    const rate = dialog.getByLabel('Commission rate (%)');
    const brandName = dialog.getByLabel('Brand name');

    await expect(save).toBeDisabled();
    await brandName.fill('A'.repeat(310));
    await expect(brandName).toHaveValue('A'.repeat(120));
    await brandName.fill(name);
    await rate.fill('100.01');
    await expect(save).toBeDisabled();
    await rate.fill('1.25');

    let saves = 0;

    await page.route('**/api/masters/brands', async route => {
      if (route.request().method() === 'POST') {
        saves += 1;
        const response = await route.fetch();

        return route.fulfill({ response });
      }

      return route.continue();
    });

    await page.screenshot({ path: info.outputPath('brand-rate-' + width + '.png') });

    const created = page.waitForResponse(r => r.url().endsWith('/api/masters/brands') && r.request().method() === 'POST');

    await save.dblclick();
    const { id } = await (await created).json();

    await expect(dialog.getByText(name, { exact: true })).toBeVisible();
    expect(saves).toBe(1);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Add Product' }).first().click();
    await dialog.locator('#master-name').fill(item);
    await dialog.locator('#master-code').fill(code);
    await dialog.locator('#prod-sale').fill('450');
    await dialog.locator('#prod-cost').fill('300');
    await dialog.getByRole('combobox', { name: 'Brand', exact: true }).fill(name);
    await page.getByRole('option', { name, exact: true }).click();

    const product = page.waitForResponse(r => r.url().endsWith('/api/masters/products') && r.request().method() === 'POST');

    await save.click();
    expect(await (await product).json()).toMatchObject({ product: { brandId: id } });
    await launch.click();
    await dialog.getByPlaceholder('Search Brands').fill(name);
    await dialog.getByRole('button', { name: 'View Products' }).click();
    await expect(page).toHaveURL(new RegExp('brandIds=' + id));
    await page.reload();
    await expect(page.getByText(item, { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name, exact: true }).click();

    const file = dialog.getByLabel('Import Product codes from Excel');
    const codes = dialog.getByRole('textbox', { name: 'Product codes', exact: true });

    const exported = await request.get('/api/masters/brands/export');

    expect(exported.status()).toBe(200);
    await file.setInputFiles({ name: 'assignments.xlsx', mimeType: 'application/octet-stream', buffer: await exported.body() });
    await expect(codes).toHaveValue(new RegExp(code));
    await file.setInputFiles({ name: 'invalid.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('invalid') });
    await expect(page.getByText(/Use a text column/)).toBeVisible();
    await file.setInputFiles({
      name: 'codes.xlsx', mimeType: 'application/octet-stream',
      buffer: buildStrictXlsxBuffer({ title: 'Codes', sheetName: 'Codes', columns: [{ key: 'code', label: 'Product Code' }], rows: [{ code }] }),
    });
    await expect(codes).toHaveValue(code);
    await dialog.getByLabel('Assign Brand').click();
    await page.getByRole('option', { name: 'Remove Brand' }).click();
    await codes.fill(code + '\n' + code);
    await expect(dialog.getByRole('button', { name: 'Update 2 Products' })).toBeDisabled();
    await codes.fill(code);
    await expect(page.getByText(/Use a text column/)).toBeHidden({ timeout: 12_000 });
    await page.screenshot({ path: info.outputPath('brand-assign-' + width + '.png') });
    await dialog.getByRole('button', { name: 'Update 1 Product' }).click();
    await expect(codes).toHaveValue('');

    const filtered = await request.get('/api/masters?entity=products&brandId=' + id);

    expect(await filtered.json()).toMatchObject({ products: [] });

    await dialog.getByPlaceholder('Search Brands').fill(name);
    await dialog.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(rate).toHaveValue('1.25');
    await rate.fill('0');
    await save.click();
    await expect(dialog.getByText('0.00%', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Edit', exact: true }).click();
    await dialog.getByRole('checkbox', { name: /Archive and use/ }).check();
    await save.click();
    await expect(dialog.getByText(name + ' (archived)')).toBeVisible();

    await dialog.getByRole('button', { name: 'Clear Brand filter' }).click();
    await expect(page).not.toHaveURL(/brandId=/);
    expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true);
    guard.assertClean();
  });
}
