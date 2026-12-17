import { expect, test, type APIRequestContext } from '@playwright/test';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

async function postJson<T>(request: APIRequestContext, path: string, data: object): Promise<T> {
  const res = await request.post('/api/' + path, { data, headers: { 'Idempotency-Key': crypto.randomUUID() } });

  expect(res.status(), await res.text()).toBe(201);

  return (await res.json()) as T;
}

test('UX feedback batch: instant sync search, invoice/bill/adjustment drawers, division auto-fill, sticky footers, and freight capitalization', async ({ page, request }) => {
  const guard = attachBrowserErrorGuards(page);
  const sfx = crypto.randomUUID().slice(0, 6).toUpperCase();

  await enableModulesForE2e(request);
  const { today } = (await (await request.get('/api/purchases/overview')).json()) as { today: string };
  const unitA = await postJson<{ businessUnit: { id: string; name: string } }>(request, 'masters/business-units', {
    code: `UA${sfx.slice(0, 4)}`, name: `Division Alpha ${sfx}`, colorHex: '#0F766E', priorityRank: 1,
  });
  const unitB = await postJson<{ businessUnit: { id: string; name: string } }>(request, 'masters/business-units', {
    code: `UB${sfx.slice(0, 4)}`, name: `Division Beta ${sfx}`, colorHex: '#2563EB', priorityRank: 2,
  });
  const cust = await postJson<{ customer: { id: string; businessName: string } }>(request, 'masters/customers', {
    accountNumber: `UXC-${sfx}`, businessName: `Alarab UX ${sfx}`, termDays: 30,
  });
  const sup = await postJson<{ supplier: { id: string; businessName: string } }>(request, 'masters/suppliers', {
    accountNumber: `UXS-${sfx}`, businessName: `Freight Co ${sfx}`, termDays: 30,
  });
  const pA = await postJson<{ product: { id: string; code: string; name: string } }>(request, 'masters/products', {
    code: `UXA-${sfx}`, name: `Alpha Screen ${sfx}`, defaultBusinessUnitId: unitA.businessUnit.id,
    productType: 'stock', salePriceMajor: '1600', purchaseCostMajor: '1000',
  });
  const pB = await postJson<{ product: { id: string; code: string; name: string } }>(request, 'masters/products', {
    code: `UXB-${sfx}`, name: `Beta Flex ${sfx}`, defaultBusinessUnitId: unitB.businessUnit.id,
    productType: 'stock', salePriceMajor: '2400', purchaseCostMajor: '1500',
  });

  await postJson(request, 'purchases/bills', {
    supplierId: sup.supplier.id, billDate: today,
    lines: [
      { productId: pA.product.id, qty: 10, unitCostMajor: '1000' },
      { productId: pB.product.id, qty: 10, unitCostMajor: '1500' },
    ],
  });

  const inv = await postJson<{ invoiceId: string; invoiceNumber: string }>(request, 'sales/invoices', {
    customerId: cust.customer.id, invoiceDate: today, priceListId: null,
    lines: [
      { productId: pA.product.id, qty: 1, unitPriceMajor: '1600' },
      { productId: pB.product.id, qty: 1, unitPriceMajor: '2400' },
    ],
  });
  const adj = await postJson<{ voucherNo: string }>(request, 'inventory/adjustments', {
    direction: 'in', date: today, productId: pA.product.id, qty: 3, unitCostMajor: '1000', reference: `Cycle ${sfx}`,
  });

  const custSyncDone = page.waitForResponse((r) => r.url().includes('/api/masters/sync') && r.url().includes('type=customers') && r.status() === 200);
  const prodSyncDone = page.waitForResponse((r) => r.url().includes('/api/masters/sync') && r.url().includes('type=products') && r.status() === 200);

  await page.goto('/pos');
  await Promise.all([custSyncDone, prodSyncDone]);

  let serverCustomerLookups = 0;
  let serverProductLookups = 0;

  page.on('request', (req) => {
    if (req.url().includes('/api/masters/search') && req.url().includes('type=customers')) {
      serverCustomerLookups += 1;
    }

    if (req.url().includes('/api/masters/search') && req.url().includes('type=products')) {
      serverProductLookups += 1;
    }
  });

  const posCustomer = page.locator('#pos-customer-input');

  await posCustomer.click();
  await posCustomer.fill(`Alarab UX ${sfx}`);
  await expect(page.getByRole('option', { name: new RegExp(`Alarab UX ${sfx}`) })).toBeVisible();
  expect(serverCustomerLookups).toBe(0);

  const posProductSearch = page.locator('[data-pos-search="true"]');

  await posProductSearch.click();
  await posProductSearch.fill(`Alpha Screen ${sfx}`);
  await expect(page.locator('#pos-rapid-search-listbox [role="option"]', { hasText: `Alpha Screen ${sfx}` }).first()).toBeVisible();
  expect(serverProductLookups).toBe(0);

  await page.goto('/sales/invoices?q=' + encodeURIComponent(inv.invoiceNumber));
  await page.getByRole('button', { name: inv.invoiceNumber, exact: true }).click();

  const invDrawer = page.getByRole('dialog');

  await expect(invDrawer).toContainText(inv.invoiceNumber);
  await expect(invDrawer).toContainText(`Alpha Screen ${sfx}`);
  await expect(invDrawer).toContainText(`Beta Flex ${sfx}`);
  await invDrawer.getByRole('button', { name: 'Duplicate Invoice', exact: true }).click();
  await expect(page).toHaveURL(/\/sales\/invoices\/new\?invoiceId=/);
  await expect(page.getByRole('button', { name: 'Post Invoice', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Post & New', exact: true })).toBeVisible();

  await page.goto('/sales/invoices?q=' + encodeURIComponent(inv.invoiceNumber));
  await page.getByRole('button', { name: inv.invoiceNumber, exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Pay', exact: true }).click();

  const payDialog = page.getByRole('dialog');
  const amountInput = payDialog.getByLabel('Amount', { exact: true });

  await expect(amountInput).toHaveValue('');
  await payDialog.getByLabel('Division', { exact: true }).click();
  await page.getByRole('option', { name: new RegExp(`Division Alpha ${sfx}`) }).click();
  await expect(amountInput).toHaveValue('1600.00');
  await payDialog.getByLabel('Division', { exact: true }).click();
  await page.getByRole('option', { name: new RegExp(`Division Beta ${sfx}`) }).click();
  await expect(amountInput).toHaveValue('2400.00');
  await amountInput.fill('500');
  await payDialog.getByLabel('Division', { exact: true }).click();
  await page.getByRole('option', { name: new RegExp(`Division Alpha ${sfx}`) }).click();
  await expect(amountInput).toHaveValue('500');
  await page.keyboard.press('Escape');

  await page.goto('/inventory/adjustments');
  await page.getByRole('searchbox').fill(adj.voucherNo);
  await expect(page.locator('tbody tr').first()).toContainText(adj.voucherNo);
  await page.getByRole('button', { name: adj.voucherNo, exact: true }).click();

  const adjDrawer = page.getByRole('dialog');

  await expect(adjDrawer).toContainText(adj.voucherNo);
  await expect(adjDrawer).toContainText(`UXA-${sfx}`);
  await expect(adjDrawer).toContainText('Journal Entries');
  await page.keyboard.press('Escape');

  await page.goto('/purchases/bills/new');
  await page.getByRole('combobox', { name: 'Supplier', exact: true }).fill(`Freight Co ${sfx}`);
  await page.getByRole('option', { name: new RegExp(`Freight Co ${sfx}`) }).click();
  await page.getByRole('combobox', { name: 'Product', exact: true }).first().fill(`UXA-${sfx}`);
  await page.getByRole('option', { name: new RegExp(`UXA-${sfx}`) }).click();
  await page.getByLabel('Unit cost', { exact: true }).first().fill('1000');
  await page.getByRole('button', { name: 'Add Expense Line', exact: true }).click();
  await page.getByLabel('Line type', { exact: true }).click();
  await page.getByRole('option', { name: 'Add to Product Cost (By Value)', exact: true }).click();
  await page.getByLabel('Description', { exact: true }).fill('Air Freight');
  await page.getByLabel('Amount', { exact: true }).fill('500');

  const [billRes] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/api/purchases/bills') && r.request().method() === 'POST'),
    page.getByRole('button', { name: 'Post Bill', exact: true }).click(),
  ]);

  expect(billRes.status()).toBe(201);

  const postedBill = (await billRes.json()) as { bill: { billNumber: string } };

  await page.goto('/purchases/bills?q=' + encodeURIComponent(postedBill.bill.billNumber));
  await page.getByRole('button', { name: postedBill.bill.billNumber, exact: true }).click();

  const billDrawer = page.getByRole('dialog');

  await expect(billDrawer).toContainText(postedBill.bill.billNumber);
  await expect(billDrawer).toContainText(`Alpha Screen ${sfx}`);
  await expect(billDrawer).toContainText('Air Freight');
  guard.assertClean();
});
