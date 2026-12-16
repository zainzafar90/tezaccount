import { expect, test } from '@playwright/test';
import { assertE2eTenantInvariants, attachBrowserErrorGuards, withAllSmartModules } from './e2e-helpers.js';

test('UAT interactive: Product Families matrix generation with per-SKU prices, copy options, bulk price, ungroup, and semibold buttons', async ({ page, request }) => {
  const restoreModules = await withAllSmartModules(request);

  try {
    const guard = attachBrowserErrorGuards(page);
    const suffix = crypto.randomUUID().slice(0, 4).toUpperCase();
    const familyName = `Cotton Polo ${suffix}`;
    const prefix = `POLO${suffix}`;

    await page.goto('/inventory/products');

    const familiesBtn = page.getByRole('button', { name: 'Families', exact: true });

    await expect(familiesBtn).toBeVisible();

    const fontWeight = await familiesBtn.evaluate((el) => getComputedStyle(el).fontWeight);

    expect(Number(fontWeight)).toBeGreaterThanOrEqual(600);

    await familiesBtn.click();

    const dialog = page.getByRole('dialog');

    await expect(dialog.getByRole('heading', { name: 'Families' })).toBeVisible();
    await dialog.getByRole('button', { name: /New Family/i }).click();

    await dialog.getByLabel('Family Name').fill(familyName);
    await dialog.getByLabel('Code Prefix').fill(prefix);
    await dialog.getByLabel('Default Sale Price').fill('1500');
    await dialog.getByLabel('Default Purchase Cost').fill('800');

    const opt1Values = dialog.getByLabel('Values (press Enter or comma)').first();

    await opt1Values.fill('S, XL');
    await opt1Values.press('Enter');

    await dialog.getByRole('button', { name: /Add Option/i }).click();
    await dialog.getByLabel('Option 2').fill('Color');

    const opt2Values = dialog.getByLabel('Values (press Enter or comma)').nth(1);

    await opt2Values.fill('Red, Blue');
    await opt2Values.press('Enter');

    await expect(dialog.getByText(/4 of 4 selected/)).toBeVisible();

    const xlRedPrice = dialog.getByLabel(`${familyName} — XL / Red sale price`);

    await xlRedPrice.fill('1850');
    await dialog.getByRole('button', { name: 'Create 4 Products' }).click();

    await expect(dialog.getByText(familyName, { exact: true })).toBeVisible();
    await expect(dialog.getByText('4 Products')).toBeVisible();

    await dialog.getByRole('button', { name: 'Start From This' }).first().click();
    await expect(dialog.getByLabel('Option 2')).toHaveValue('Color');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();

    await dialog.getByRole('button', { name: 'View Products' }).first().click();
    await expect(dialog).toHaveCount(0);

    const xlRedRow = page.getByRole('row', { name: new RegExp(`${prefix}-XL-RED`) });
    const sRedRow = page.getByRole('row', { name: new RegExp(`${prefix}-S-RED`) });

    await expect(xlRedRow).toBeVisible();
    await expect(xlRedRow).toContainText('1,850');
    await expect(xlRedRow).toContainText('Size: XL');
    await expect(sRedRow).toBeVisible();
    await expect(sRedRow).toContainText('1,500');

    await page.getByRole('button', { name: familyName }).click();
    await expect(dialog.getByRole('heading', { name: 'Families' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Manage', exact: true }).first().click();

    await dialog.getByLabel('Bulk Sale Price').fill('1950');
    await dialog.getByRole('button', { name: /Apply to 4 Active Products/i }).click();
    await expect(dialog.getByText('1,950').first()).toBeVisible();

    await dialog.getByRole('button', { name: /Ungroup Family/i }).click();
    await expect(dialog.getByText(familyName, { exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    await page.getByPlaceholder(/Filter by name or code/i).fill(`${prefix}-XL-RED`);
    await expect(page.getByRole('row', { name: new RegExp(`${prefix}-XL-RED`) })).toContainText('1,950');

    guard.assertClean();
    await assertE2eTenantInvariants(request, 'uat-product-families');
  } finally {
    await restoreModules();
  }
});

test('UAT interactive: Matrix Line Adder with custom Options across Supplier Bill, Sales Invoice, and Family Sale Summary report', async ({ page, request }) => {
  const restoreModules = await withAllSmartModules(request);

  try {
    const guard = attachBrowserErrorGuards(page);
    const suffix = crypto.randomUUID().slice(0, 4).toUpperCase();
    const familyName = `Solar Battery ${suffix}`;
    const prefix = `BAT${suffix}`;

    const genRes = await request.post('/api/masters/product-families/generate', {
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      data: {
        name: familyName,
        options: [
          { name: 'Voltage', values: ['12V', '24V'] },
          { name: 'Capacity', values: ['100Ah', '150Ah'] },
        ],
        defaults: { productType: 'stock', warrantyCapPolicy: 'sale_relative', defaultCustomerWarrantyDays: 30 },
        items: [
          { code: `${prefix}-12-100`, name: `${familyName} — 12V / 100Ah`, optionValues: { Voltage: '12V', Capacity: '100Ah' }, salePriceMajor: '24000', purchaseCostMajor: '18000' },
          { code: `${prefix}-24-150`, name: `${familyName} — 24V / 150Ah`, optionValues: { Voltage: '24V', Capacity: '150Ah' }, salePriceMajor: '36000', purchaseCostMajor: '28000' },
        ],
      },
    });

    expect(genRes.status()).toBe(201);

    await page.goto('/purchases/bills/new');

    const supplierBox = page.locator('[data-page-content]').getByRole('combobox').first();

    await supplierBox.click();
    await page.getByRole('option').first().click();

    await page.getByRole('button', { name: 'Add Matrix', exact: true }).click();
    const matrixDialog = page.getByRole('dialog');

    await expect(matrixDialog.getByRole('heading', { name: /Add Products by Family Matrix/i })).toBeVisible();
    await matrixDialog.getByRole('combobox', { name: 'Product Family' }).click();
    await page.getByRole('option', { name: new RegExp(familyName) }).click();
    await matrixDialog.getByLabel('12V / 100Ah quantity').fill('5');
    await matrixDialog.getByLabel('24V / 150Ah quantity').fill('3');
    await matrixDialog.getByRole('button', { name: 'Add 2 Lines', exact: true }).click();
    await expect(matrixDialog).toHaveCount(0);

    await page.getByRole('button', { name: /Save & Post|Post Bill/i }).first().click();
    await expect(page).toHaveURL(/\/purchases/);

    await page.goto('/sales/invoices/new');

    const customerBox = page.locator('[data-page-content]').getByRole('combobox').first();

    await customerBox.click();
    await page.getByRole('option').first().click();

    await page.getByRole('button', { name: 'Add Matrix', exact: true }).click();
    await expect(matrixDialog.getByRole('heading', { name: /Add Products by Family Matrix/i })).toBeVisible();
    await matrixDialog.getByRole('combobox', { name: 'Product Family' }).click();
    await page.getByRole('option', { name: new RegExp(familyName) }).click();
    await matrixDialog.getByLabel('12V / 100Ah quantity').fill('2');
    await matrixDialog.getByLabel('24V / 150Ah quantity').fill('1');
    await matrixDialog.getByRole('button', { name: 'Add 2 Lines', exact: true }).click();
    await expect(matrixDialog).toHaveCount(0);

    await expect(page.locator('[data-page-content]')).toContainText('84,000');

    const postBtn = page.getByRole('button', { name: 'Post Invoice', exact: true });

    await expect(postBtn).toBeEnabled();
    await postBtn.click();
    await expect(page.getByRole('dialog').getByRole('heading').first()).toBeVisible();

    await page.goto('/reports');
    await page.locator('[data-page-content]').getByRole('button', { name: 'Family Sale Summary', exact: true }).click();

    const reportDialog = page.getByRole('dialog');

    await reportDialog.getByRole('button', { name: /Run Report/i }).click();

    const familyRow = reportDialog.getByRole('row', { name: new RegExp(familyName) });

    await expect(familyRow).toBeVisible();
    await expect(familyRow).toContainText('84000');

    guard.assertClean();
    await assertE2eTenantInvariants(request, 'uat-product-families-v2');
  } finally {
    await restoreModules();
  }
});
