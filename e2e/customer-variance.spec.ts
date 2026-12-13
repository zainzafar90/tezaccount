import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { todayPktIsoDate } from '../apps/web/src/app/format-date.js';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

async function issueInvoice(request: APIRequestContext, name: string) {
  await enableModulesForE2e(request);

  async function post<T>(path: string, data: object) {
    const response = await request.post('/api/' + path, { data, headers: { 'Idempotency-Key': crypto.randomUUID() } });

    expect(response.status(), await response.text()).toBe(201);

    return await response.json() as T;
  }

  const { product } = await post<{ product: { id: string } }>('masters/products', {
    code: 'VAR-' + crypto.randomUUID().slice(0, 8), name: 'Consultation', productType: 'service',
    salePriceMajor: '100', purchaseCostMajor: '0',
  });
  const { customer } = await post<{ customer: { id: string } }>('masters/customers', { businessName: name });
  const invoiceDate = todayPktIsoDate();

  await post('sales/invoices', {
    customerId: customer.id, invoiceDate, dueDate: invoiceDate,
    lines: [{ productId: product.id, qty: 1, unitPriceMajor: '100.45', taxRatePct: 0 }],
  });
}

async function choose(page: Page, name: string) {
  const report = page.getByRole('dialog').getByRole('combobox', { name: 'Report', exact: true });

  await report.fill(name);
  await page.getByRole('option', { name, exact: true }).click();
}

for (const width of [375, 1440]) {
  test('Customer variance drill-down, independent filters and exports at ' + width, async ({ request, page }, info) => {
    const guard = attachBrowserErrorGuards(page);
    const customer = 'Mango Trade ' + width;

    await issueInvoice(request, customer);
    await page.setViewportSize({ width, height: width === 375 ? 812 : 960 });
    await page.emulateMedia({ colorScheme: width === 375 ? 'dark' : 'light' });
    await page.goto('/reports?reportId=receivables_aging');
    await choose(page, 'Customers Variance Summary');

    const dialog = page.getByRole('dialog');
    const run = dialog.getByRole('button', { name: 'Run Report' });
    const zero = dialog.getByRole('checkbox', { name: 'Hide zero variance' });
    const closing = dialog.getByRole('checkbox', { name: 'Hide zero closing outstanding' });

    await expect(dialog.getByLabel('Date range', { exact: true })).toContainText('Year to date');
    await zero.press('Space');
    await expect(zero).toBeChecked();
    await expect(closing).not.toBeChecked();
    await closing.check();
    await run.click();

    const action = page.getByRole('button', { name: 'Transactions for ' + customer, exact: true });

    await action.scrollIntoViewIfNeeded();
    await expect(action).toBeVisible();
    await page.screenshot({ path: info.outputPath('variance-summary-' + width + '.png') });
    await action.press('Enter');

    const drill = page.getByRole('dialog', { name: 'Transaction detail' });

    await expect(drill.getByRole('cell', { name: customer })).toBeVisible();
    await expect(drill.getByRole('cell', { name: '100.45' })).toBeVisible();
    if (width === 375) {
      await drill.locator('tbody').getByRole('button', { name: 'Actions' }).first().click();
      await page.getByRole('menuitem', { name: 'View row 1' }).click();
      await expect(page.getByText('Row 1 of 1', { exact: true })).toBeVisible();
    }

    await page.screenshot({ path: info.outputPath('variance-detail-' + width + '.png') });

    if (width === 375) {
      await page.keyboard.press('Escape');
      await expect(page.getByText('Row 1 of 1', { exact: true })).toHaveCount(0);
    }

    await page.keyboard.press('Escape');
    await expect(drill).toHaveCount(0);

    await choose(page, 'Customers Variance by Recovery');
    const later = dialog.getByRole('checkbox', { name: /Show later Receipt applications/ });

    await later.check();
    await run.click();
    await expect(dialog.getByRole('columnheader', { name: /Later Applications/ })).toBeVisible();
    await expect(action).toBeVisible();
    await choose(page, 'Customers Variance by Period');
    await expect(later).toHaveCount(0);
    await expect(dialog.getByLabel('Compare from', { exact: true })).toBeVisible();
    await run.click();
    await expect(action).toHaveCount(3);

    if (width > 1000) {
      for (const [name, signature] of [['Excel', 'PK'], ['PDF', '%PDF-']] as const) {
        const file = page.waitForEvent('download');

        await dialog.getByRole('button', { name: 'Export ' + name }).click();
        const bytes = await readFile(await (await file).path());

        expect(bytes.toString('ascii', 0, signature.length)).toBe(signature);
      }
    }

    await choose(page, 'Sale Recovery (By Date)');
    await expect(zero).toHaveCount(0);
    await expect(closing).toHaveCount(0);
    await expect(dialog.getByLabel('Date range', { exact: true })).toContainText('All dates');
    guard.assertClean();
  });
}
