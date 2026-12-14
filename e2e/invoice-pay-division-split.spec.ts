import { expect, test, type APIRequestContext } from '@playwright/test';
import { assertE2eTenantInvariants, attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

interface UnitDto {
  id: string;
  name: string;
  code: string;
}

async function seedDivisionsAndInvoices(request: APIRequestContext, suffix: string) {
  await enableModulesForE2e(request);
  const overview = (await (await request.get('/api/khata/overview?limit=1&slim=1')).json()) as {
    today: string;
    businessUnits: UnitDto[];
  };
  const today = overview.today;
  let units = overview.businessUnits;

  if (units.length < 2) {
    const extra = await request.post('/api/masters/business-units', {
      data: { code: 'D2' + suffix.slice(0, 4).toUpperCase(), name: 'Batteries ' + suffix, priorityRank: 2 },
    });

    expect(extra.status(), await extra.text()).toBe(201);
    const created = (await extra.json()) as { businessUnit: UnitDto };

    units = [...units, created.businessUnit];
  }

  const [unitA, unitB] = units;
  const cust1Res = await request.post('/api/masters/customers', { data: { businessName: 'SingleDiv ' + suffix, termDays: 10 } });
  const cust2Res = await request.post('/api/masters/customers', { data: { businessName: 'MultiDiv ' + suffix, termDays: 10 } });
  const prodARes = await request.post('/api/masters/products', {
    data: { code: 'PA' + suffix, name: 'UnitA Item ' + suffix, salePriceMajor: '1000', purchaseCostMajor: '400', defaultBusinessUnitId: unitA.id },
  });
  const prodBRes = await request.post('/api/masters/products', {
    data: { code: 'PB' + suffix, name: 'UnitB Item ' + suffix, salePriceMajor: '1500', purchaseCostMajor: '600', defaultBusinessUnitId: unitB.id },
  });

  expect(cust1Res.status()).toBe(201);
  expect(cust2Res.status()).toBe(201);
  expect(prodARes.status()).toBe(201);
  expect(prodBRes.status()).toBe(201);

  const cust1 = ((await cust1Res.json()) as { customer: { id: string } }).customer.id;
  const cust2 = ((await cust2Res.json()) as { customer: { id: string } }).customer.id;
  const prodA = ((await prodARes.json()) as { product: { id: string } }).product.id;
  const prodB = ((await prodBRes.json()) as { product: { id: string } }).product.id;

  const yesterday = new Date(Date.parse(today + 'T00:00:00Z') - 86_400_000).toISOString().slice(0, 10);

  for (const productId of [prodA, prodB]) {
    const adj = await request.post('/api/inventory/adjustments', {
      data: { productId, direction: 'in', qty: 10, date: yesterday, unitCostMajor: '400' },
    });

    expect(adj.status(), await adj.text()).toBe(201);
  }

  const oldInvRes = await request.post('/api/sales/invoices', {
    headers: { 'Idempotency-Key': crypto.randomUUID() },
    data: {
      customerId: cust2, invoiceDate: yesterday,
      lines: [{ productId: prodA, businessUnitId: unitA.id, qty: 1, unitPriceMajor: '1000', taxRatePct: 0 }],
    },
  });
  const singleInvRes = await request.post('/api/sales/invoices', {
    headers: { 'Idempotency-Key': crypto.randomUUID() },
    data: {
      customerId: cust1, invoiceDate: today,
      lines: [{ productId: prodA, businessUnitId: unitA.id, qty: 2, unitPriceMajor: '1000', taxRatePct: 0 }],
    },
  });
  const multiInvRes = await request.post('/api/sales/invoices', {
    headers: { 'Idempotency-Key': crypto.randomUUID() },
    data: {
      customerId: cust2, invoiceDate: today,
      lines: [
        { productId: prodA, businessUnitId: unitA.id, qty: 2, unitPriceMajor: '1000', taxRatePct: 0 },
        { productId: prodB, businessUnitId: unitB.id, qty: 2, unitPriceMajor: '1500', taxRatePct: 0 },
      ],
    },
  });

  expect(oldInvRes.status(), await oldInvRes.text()).toBe(201);
  expect(singleInvRes.status(), await singleInvRes.text()).toBe(201);
  expect(multiInvRes.status(), await multiInvRes.text()).toBe(201);

  const oldInv = (await oldInvRes.json()) as { invoiceId: string; invoiceNumber: string };
  const singleInv = (await singleInvRes.json()) as { invoiceId: string; invoiceNumber: string };
  const multiInv = (await multiInvRes.json()) as { invoiceId: string; invoiceNumber: string };

  return { unitA, unitB, cust2, oldInv, singleInv, multiInv };
}

test('Invoices Pay button, single-division note, manual split posting, and New Invoice division column', async ({ page, request }) => {
  const guard = attachBrowserErrorGuards(page);
  const suffix = crypto.randomUUID().slice(0, 6);
  const { unitA, unitB, cust2, oldInv, singleInv, multiInv } = await seedDivisionsAndInvoices(request, suffix);
  const dialog = page.getByRole('dialog', { name: 'Receive Payment' });
  const submit = dialog.getByRole('button', { name: 'Receive Payment', exact: true });

  await page.goto('/sales/invoices');

  const oldRow = page.getByRole('row').filter({ hasText: oldInv.invoiceNumber });

  await oldRow.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(dialog.getByLabel('Amount', { exact: true })).toHaveValue('1000.00');
  await dialog.getByLabel('Amount', { exact: true }).fill('');
  await dialog.getByRole('button', { name: /Split between divisions/i }).click();
  await page.getByRole('option', { name: 'Manual split', exact: true }).click();
  await dialog.getByRole('button', { name: /Invoice for manual split/i }).click();
  await page.getByRole('option', { name: new RegExp(multiInv.invoiceNumber) }).click();
  await dialog.getByLabel('Amount', { exact: true }).fill('2000');
  await expect(dialog.getByText(`Applied to ${multiInv.invoiceNumber} using your manual division split`)).toBeVisible();
  await expect(dialog.getByLabel(`Amount for ${unitB.name}`, { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await page.goto('/sales/receipts/new?customerId=' + cust2);
  await dialog.getByLabel('Amount', { exact: true }).fill('1000');
  await dialog.getByRole('button', { name: /Split between divisions/i }).click();
  await page.getByRole('option', { name: 'Manual split', exact: true }).click();
  await expect(dialog.getByText(`Applied to ${multiInv.invoiceNumber} using your manual division split`)).toBeVisible();
  await dialog.getByRole('button', { name: /Split between divisions/i }).click();
  await page.getByRole('option', { name: 'Proportional to what is owed', exact: true }).click();
  await expect(dialog.getByText('Settles oldest bills first')).toBeVisible();
  const oldestPaid = page.waitForResponse((res) => res.url().endsWith('/api/sales/tranches') && res.request().method() === 'POST');

  await submit.click();
  const oldestRes = await oldestPaid;

  expect(oldestRes.status(), await oldestRes.text()).toBe(201);
  expect(oldestRes.request().postDataJSON().invoiceAllocations).toEqual([{ invoiceId: oldInv.invoiceId, amountMajor: '1000.00' }]);

  await page.goto('/sales/invoices');

  const singleRow = page.getByRole('row').filter({ hasText: singleInv.invoiceNumber });

  await expect(singleRow.getByRole('button', { name: 'Pay', exact: true })).toBeVisible();
  await singleRow.getByRole('button', { name: 'Pay', exact: true }).click();

  await expect(dialog.getByText(new RegExp(`Settling to ${unitA.name} only`))).toBeVisible();
  await dialog.getByLabel('Amount', { exact: true }).fill('1000');
  await expect(dialog.getByText('The bills you picked add up to more than the amount.')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  const multiRow = page.getByRole('row').filter({ hasText: multiInv.invoiceNumber });

  await multiRow.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(dialog.getByRole('button', { name: /Split between divisions/i })).toBeVisible();
  await dialog.getByLabel('Amount', { exact: true }).fill('2000');
  await dialog.getByRole('button', { name: /Split between divisions/i }).click();
  await page.getByRole('option', { name: 'Manual split', exact: true }).click();

  const inputA = dialog.getByLabel(`Amount for ${unitA.name}`, { exact: true });
  const inputB = dialog.getByLabel(`Amount for ${unitB.name}`, { exact: true });

  await inputA.fill('100');
  await inputB.fill('100');
  await expect(dialog.getByText(/Assign .*1,800/)).toBeVisible();
  await expect(submit).toBeDisabled();

  await inputA.fill('500');
  await inputB.fill('1500');
  await expect(submit).toBeEnabled();
  await expect(submit).toBeInViewport();

  const posted = page.waitForResponse((res) => res.url().endsWith('/api/sales/tranches') && res.request().method() === 'POST');

  await submit.click();
  const payment = await posted;

  expect(payment.status(), await payment.text()).toBe(201);
  expect(payment.request().postDataJSON()).toMatchObject({
    invoiceId: multiInv.invoiceId,
    allocationMode: 'manual',
    manualSplits: [
      { businessUnitId: unitA.id, amountMajor: '500.00' },
      { businessUnitId: unitB.id, amountMajor: '1500.00' },
    ],
  });
  expect(payment.request().postDataJSON().invoiceAllocations).toBeUndefined();
  await expect(dialog).toHaveCount(0);

  await multiRow.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(dialog.getByLabel('Amount', { exact: true })).toHaveValue('3000.00');
  const fullPaid = page.waitForResponse((res) => res.url().endsWith('/api/sales/tranches') && res.request().method() === 'POST');

  await submit.click();
  expect((await fullPaid).status()).toBe(201);
  await expect(dialog).toHaveCount(0);
  await expect(multiRow.getByRole('button', { name: 'Pay', exact: true })).toHaveCount(0);

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 375, height: 812 });
  await singleRow.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(dialog.getByText(new RegExp(`Settling to ${unitA.name} only`))).toBeVisible();
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/sales/invoices/new');
  await expect(page.getByRole('columnheader', { name: 'Division', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Batch & Division', exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'Batch / lot', exact: true })).toBeVisible();

  await assertE2eTenantInvariants(request, 'invoice-pay-division-split');
  guard.assertClean();
});
