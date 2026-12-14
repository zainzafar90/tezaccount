import { expect, test } from '@playwright/test';
import { assertE2eTenantInvariants, attachBrowserErrorGuards, withAllSmartModules } from './e2e-helpers.js';

function formatPktDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
}

test('UAT interactive: Divisions creation surfaces across Business Settings, New Invoice, Dashboard, and Accounting', async ({ page, request }) => {
  const restoreModules = await withAllSmartModules(request);

  try {
    const guard = attachBrowserErrorGuards(page);
    const suffix = crypto.randomUUID().slice(0, 4).toUpperCase();
    const divName = `Hardware ${suffix}`;
    const divCode = `HW${suffix}`;

    await page.goto('/settings?settingsTab=business');
    await page.getByRole('button', { name: /Add Division/i }).click();

    const dialog = page.getByRole('dialog');

    await dialog.locator('#master-name').fill(divName);
    await dialog.locator('#master-code').fill(divCode);
    await dialog.locator('#unit-rank').fill('5');
    await dialog.getByRole('button', { name: /^Save/i }).click();
    await expect(dialog).toHaveCount(0);

    const divRow = page.getByRole('row', { name: new RegExp(divName) });

    await expect(divRow).toBeVisible();
    await expect(divRow.getByText('Active', { exact: true })).toBeVisible();

    await divRow.getByRole('button').last().click();
    await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
    await expect(divRow.getByText('Archived', { exact: true })).toBeVisible();
    await divRow.getByRole('button').last().click();
    await page.getByRole('menuitem', { name: 'Activate', exact: true }).click();
    await expect(divRow.getByText('Active', { exact: true })).toBeVisible();

    await page.goto('/sales/invoices/new');
    await expect(page.getByRole('columnheader', { name: /Division/i })).toBeVisible();
    const firstDivBtn = page.locator('tbody tr').first().locator('button[aria-haspopup="listbox"]').last();

    await expect(firstDivBtn).toBeVisible();
    await firstDivBtn.click();
    await page.getByRole('option', { name: new RegExp(divName) }).click();
    await expect(firstDivBtn).toContainText(divName);

    await page.goto('/');
    await expect(page.locator('[data-page-content]')).toContainText(divName);

    await page.goto('/accounts/journals');
    await expect(page.locator('[data-page-content]').getByText(divName).first()).toBeVisible();
    guard.assertClean();
    await assertE2eTenantInvariants(request, 'uat-divisions');
  } finally {
    await restoreModules();
  }
});

test('UAT interactive: Banking Payments, Receipts, Contra, and Reconcile tabs', async ({ page, request }) => {
  const restoreModules = await withAllSmartModules(request);

  try {
    const guard = attachBrowserErrorGuards(page);

    for (const tab of [
      { url: '/accounts/cash-bank/payments', btn: 'New Payment' },
      { url: '/accounts/cash-bank/receipts', btn: 'New Receipt' },
      { url: '/accounts/cash-bank/contra', btn: 'New Contra' },
    ]) {
      await page.goto(tab.url);
      const primaryBtn = page.locator('[data-page-content]').getByRole('button', { name: tab.btn, exact: true });

      await expect(primaryBtn).toBeVisible();
      await primaryBtn.click();

      const dialog = page.getByRole('dialog');

      await expect(dialog.getByRole('heading').first()).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    }

    await page.goto('/accounts/cash-bank/reconcile');
    const content = page.locator('[data-page-content]');

    await expect(content.getByRole('heading', { name: /Bank Reconciliation/i })).toBeVisible();
    await expect(content.getByLabel(/Statement Date/i).or(content.getByText(/Statement Balance/i)).first()).toBeVisible();
    guard.assertClean();
  } finally {
    await restoreModules();
  }
});

test('UAT interactive: Option C Product Brands archive/reactivate and Quotation Workbench Updated date', async ({ page, request }) => {
  const restoreModules = await withAllSmartModules(request);

  try {
    const guard = attachBrowserErrorGuards(page);
    const suffix = crypto.randomUUID().slice(0, 5);
    const brandName = `Brand ${suffix}`;

    await page.goto('/inventory/products');
    await page.getByRole('button', { name: 'Brands', exact: true }).click();
    const dialog = page.getByRole('dialog');

    await dialog.getByRole('button', { name: 'New Brand' }).click();
    await dialog.getByLabel('Brand name').fill(brandName);
    await dialog.getByLabel('Commission rate (%)').fill('2.5');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog.getByText(brandName, { exact: true })).toBeVisible();

    await dialog.getByPlaceholder('Search Brands').fill(brandName);
    await dialog.getByRole('button', { name: 'Edit', exact: true }).click();
    await dialog.getByRole('checkbox', { name: /Archive and use/ }).check();
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog.getByText(`${brandName} (archived)`)).toBeVisible();

    await dialog.getByRole('button', { name: 'Edit', exact: true }).click();
    await dialog.getByRole('checkbox', { name: /Archive and use/ }).uncheck();
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog.getByText(brandName, { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');

    const masters = await (await request.get('/api/masters?limit=5')).json() as {
      customers: Array<{ id: string }>;
      products: Array<{ id: string }>;
    };
    const custId = masters.customers[0]?.id;
    const prodId = masters.products[0]?.id;

    expect(custId).toBeTruthy();
    expect(prodId).toBeTruthy();

    const today = formatPktDate();
    const createRes = await request.post('/api/sales/pipeline', {
      data: {
        docType: 'SQ',
        customerId: custId,
        docDate: today,
        notes: 'UAT quote',
        lines: [{ productId: prodId, qty: 1, unitPriceMajor: '500', itemDiscountPct: 0, taxPct: 0 }],
      },
    });

    expect(createRes.status()).toBe(201);
    const { document: sq } = await createRes.json() as { document: { id: string; docNumber: string } };
    const detailRes = await request.get(`/api/sales/quotes/${encodeURIComponent(sq.id)}`);

    expect(detailRes.status()).toBe(200);
    const { quotation } = await detailRes.json() as { quotation: { updatedAt?: string } };

    expect(quotation.updatedAt).toBeTruthy();
    const [yyyy, mm, dd] = formatPktDate(new Date(quotation.updatedAt ?? '')).split('-');

    await page.goto(`/sales/quotations/edit?quoteId=${sq.id}`);
    await expect(page.getByRole('heading', { name: sq.docNumber })).toBeVisible();
    await expect(page.getByText(new RegExp(`Updated (?:${dd}[/-]${mm}[/-]${yyyy}|${yyyy}-${mm}-${dd})`, 'i'))).toBeVisible();
    guard.assertClean();
    await assertE2eTenantInvariants(request, 'uat-brands-quotations');
  } finally {
    await restoreModules();
  }
});
