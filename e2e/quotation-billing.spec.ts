import { expect, test } from '@playwright/test';
import { todayPktIsoDate } from '../apps/web/src/app/format-date.js';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

for (const width of [375, 1440]) {
  test('Authorize a Quotation increase and inspect the overbilling report at ' + width, async ({ page, request }, info) => {
    const guard = attachBrowserErrorGuards(page);
    const dialog = page.getByRole('dialog');
    const suffix = crypto.randomUUID().slice(0, 6);
    const capture = async (step: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ animations: 'disabled', path: info.outputPath('quotation-' + step + '-' + width + '.png') });
    };

    await enableModulesForE2e(request);
    const buyer = await request.post('/api/masters/customers', { data: { businessName: 'Shop ' + suffix } });
    const product = await request.post('/api/masters/products', {
      data: { code: 'QB-' + suffix, name: 'Installation ' + suffix, productType: 'service', salePriceMajor: '1000' },
    });

    expect(buyer.status(), await buyer.text()).toBe(201);
    expect(product.status(), await product.text()).toBe(201);

    const customerId = (await buyer.json()).customer.id;
    const productId = (await product.json()).product.id;
    const created = await request.post('/api/sales/pipeline', {
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      data: { docType: 'SQ', customerId, docDate: todayPktIsoDate(), lines: [{ productId, qty: 1, unitPriceMajor: '1000' }] },
    });

    expect(created.status(), await created.text()).toBe(201);
    const { docNumber, id } = (await created.json()).document;

    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(theme => localStorage.setItem('tezaccount-theme', theme), width === 375 ? 'dark' : 'light');
    await page.goto('/sales/quotations?q=' + docNumber);

    const settings = page.getByRole('button', { name: 'Billing rules', exact: true });
    const row = page.getByRole('row').filter({ hasText: docNumber });
    const openBillingException = async () => {
      await row.getByRole('button', { name: 'Actions', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Billing exception', exact: true }).click();
    };

    await settings.press('Enter');
    await dialog.getByLabel('Quantity tolerance (%)').fill('125');
    await expect(dialog.getByRole('button', { name: 'Save billing rules' })).toBeDisabled();
    await dialog.getByLabel('Quantity tolerance (%)').fill('5');
    await dialog.getByLabel('Quantity rule').click();
    await page.getByRole('option', { name: 'Warn and require authority' }).click();
    await capture('rules');
    await dialog.getByRole('button', { name: 'Save billing rules' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('Billing rules saved')).toBeVisible();
    await expect(page.getByText('Billing rules saved')).toBeHidden({ timeout: 10000 });
    await openBillingException();
    await dialog.getByLabel('New unit price').fill('1100');
    await expect(dialog.getByText(/exceeds a strict limit/)).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Request increase' })).toBeDisabled();
    await dialog.getByLabel('New unit price').fill('1000');
    await dialog.getByLabel('New quantity').fill('1.05');
    await expect(dialog.getByText(/within the allowed tolerances/)).toBeVisible();
    await dialog.getByLabel('New quantity').fill('2');
    await dialog.getByLabel('Reason for increase').fill('Customer requested a second installation');
    await dialog.getByRole('checkbox').check();
    await capture('request');
    await dialog.getByRole('button', { name: 'Request increase' }).dblclick();
    await expect(dialog.getByText(/Authorized terms/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('Increase authorized', { exact: true })).toBeVisible();
    await openBillingException();
    await expect(dialog.getByText(/Proposed 2/)).toBeVisible();
    const applied = page.waitForResponse(response => response.url().endsWith(id + '/billing') && response.request().method() === 'POST');

    await dialog.getByRole('button', { name: 'Post Sales Invoice' }).click();
    const posted = await applied;

    expect(posted.status(), await posted.text()).toBe(201);
    const { invoiceNumber } = (await posted.json()).invoice;

    await expect(dialog).toHaveCount(0);
    await page.goto('/reports?reportId=order_pipeline');
    const name = 'Sale Quotations Detail OverBilled';

    await dialog.getByRole('combobox', { name: 'Report', exact: true }).fill(name);
    await page.getByRole('option', { name, exact: true }).click();
    await dialog.getByRole('button', { name: 'Run Report' }).click();
    const original = dialog.getByRole('link', { name: docNumber, exact: true });

    await expect(original).toHaveAttribute('href', '/sales/quotations/edit?quoteId=' + id);
    await expect(dialog.getByRole('link', { name: invoiceNumber, exact: true })).toHaveAttribute('href', /\/sales\/invoices\?numberFrom=/);
    await original.scrollIntoViewIfNeeded();
    await capture('report');
    await page.goto('/sales/quotations/edit?quoteId=' + id);
    await expect(page.getByText(/Original terms and gross invoiced quantity/)).toBeVisible();
    await expect(page.getByText(/Quoted 1 × 1000/)).toContainText('2.0000');
    guard.assertClean();
  });
}
