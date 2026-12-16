import { expect, test, type APIRequestContext } from '@playwright/test';
import { assertE2eTenantInvariants, attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

interface UnitDto {
  id: string;
  name: string;
  code: string;
}

async function post201<T>(request: APIRequestContext, url: string, data: unknown, idem = false): Promise<T> {
  const res = await request.post(url, { data, headers: idem ? { 'Idempotency-Key': crypto.randomUUID() } : undefined });

  expect(res.status(), await res.text()).toBe(201);

  return res.json() as Promise<T>;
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
    const { businessUnit } = await post201<{ businessUnit: UnitDto }>(request, '/api/masters/business-units', {
      code: 'D2' + suffix.slice(0, 4).toUpperCase(), name: 'Batteries ' + suffix, priorityRank: 2,
    });

    units = [...units, businessUnit];
  }

  const [unitA, unitB] = units;
  const { customer: c1 } = await post201<{ customer: { id: string } }>(request, '/api/masters/customers', { businessName: 'SingleDiv ' + suffix, termDays: 10 });
  const { customer: c2 } = await post201<{ customer: { id: string } }>(request, '/api/masters/customers', { businessName: 'MultiDiv ' + suffix, termDays: 10 });
  const { product: pA } = await post201<{ product: { id: string } }>(request, '/api/masters/products', {
    code: 'PA' + suffix, name: 'UnitA Item ' + suffix, salePriceMajor: '1000', purchaseCostMajor: '400', defaultBusinessUnitId: unitA.id,
  });
  const { product: pB } = await post201<{ product: { id: string } }>(request, '/api/masters/products', {
    code: 'PB' + suffix, name: 'UnitB Item ' + suffix, salePriceMajor: '1500', purchaseCostMajor: '600', defaultBusinessUnitId: unitB.id,
  });
  const yesterday = new Date(Date.parse(today + 'T00:00:00Z') - 86_400_000).toISOString().slice(0, 10);

  for (const productId of [pA.id, pB.id]) {
    await post201(request, '/api/inventory/adjustments', { productId, direction: 'in', qty: 10, date: yesterday, unitCostMajor: '400' });
  }

  type InvDto = { invoiceId: string; invoiceNumber: string };
  const oldInv = await post201<InvDto>(request, '/api/sales/invoices', {
    customerId: c2.id, invoiceDate: yesterday,
    lines: [{ productId: pA.id, businessUnitId: unitA.id, qty: 1, unitPriceMajor: '1000', taxRatePct: 0 }],
  }, true);
  const singleInv = await post201<InvDto>(request, '/api/sales/invoices', {
    customerId: c1.id, invoiceDate: today,
    lines: [{ productId: pA.id, businessUnitId: unitA.id, qty: 2, unitPriceMajor: '1000', taxRatePct: 0 }],
  }, true);
  const multiInv = await post201<InvDto>(request, '/api/sales/invoices', {
    customerId: c2.id, invoiceDate: today,
    lines: [
      { productId: pA.id, businessUnitId: unitA.id, qty: 2, unitPriceMajor: '1000', taxRatePct: 0 },
      { productId: pB.id, businessUnitId: unitB.id, qty: 2, unitPriceMajor: '1500', taxRatePct: 0 },
    ],
  }, true);

  return { unitA, unitB, cust2: c2.id, oldInv, singleInv, multiInv };
}

test('Invoices Pay button, blank initial amount, single-division and manual receipt splits, and New Invoice division column', async ({ page, request }) => {
  const guard = attachBrowserErrorGuards(page);
  const suffix = crypto.randomUUID().slice(0, 6);
  const { unitA, unitB, cust2, oldInv, singleInv, multiInv } = await seedDivisionsAndInvoices(request, suffix);
  const dialog = page.getByRole('dialog', { name: 'Receive Payment' });
  const submit = dialog.getByRole('button', { name: 'Receive Payment', exact: true });

  await page.goto('/sales/invoices');

  const oldRow = page.getByRole('row').filter({ hasText: oldInv.invoiceNumber });

  await oldRow.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(dialog.getByLabel('Amount', { exact: true })).toHaveValue('');
  await expect(dialog.getByRole('button', { name: /Full invoice/i })).toBeVisible();
  await dialog.getByRole('button', { name: /Division/i }).click();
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
  await dialog.getByRole('button', { name: /Division/i }).click();
  await page.getByRole('option', { name: 'Manual split', exact: true }).click();
  await expect(dialog.getByText(`Applied to ${multiInv.invoiceNumber} using your manual division split`)).toBeVisible();
  await dialog.getByRole('button', { name: /Division/i }).click();
  await page.getByRole('option', { name: 'All divisions · Proportional', exact: true }).click();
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
  await expect(dialog.getByLabel('Amount', { exact: true })).toHaveValue('');
  await expect(dialog.getByText(new RegExp(`Settling to ${unitA.name} only`))).toBeVisible();
  await dialog.getByLabel('Amount', { exact: true }).fill('1000');
  await expect(dialog.getByText('The bills you picked add up to more than the amount.')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  const multiRow = page.getByRole('row').filter({ hasText: multiInv.invoiceNumber });

  await multiRow.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(dialog.getByLabel('Amount', { exact: true })).toHaveValue('');
  await dialog.getByLabel('Amount', { exact: true }).fill('1500');
  await dialog.getByRole('button', { name: /Division/i }).click();
  await page.getByRole('option', { name: new RegExp(`${unitB.name} only`, 'i') }).click();
  await expect(dialog.getByText(`Applies to ${multiInv.invoiceNumber} · ${unitB.name} only`)).toBeVisible();
  await expect(dialog.getByRole('button', { name: new RegExp(`Full ${unitB.name}`, 'i') })).toBeVisible();
  const singleDivPost = page.waitForResponse((res) => res.url().endsWith('/api/sales/tranches') && res.request().method() === 'POST');

  await submit.click();
  const singleDivRes = await singleDivPost;

  expect(singleDivRes.status(), await singleDivRes.text()).toBe(201);
  expect(singleDivRes.request().postDataJSON()).toMatchObject({
    businessUnitId: unitB.id,
    invoiceAllocations: [{ invoiceId: multiInv.invoiceId, amountMajor: '1500.00' }],
  });
  await expect(dialog).toHaveCount(0);

  await multiRow.getByRole('button', { name: 'Pay', exact: true }).click();
  await dialog.getByLabel('Amount', { exact: true }).fill('1500');
  await dialog.getByRole('button', { name: /Division/i }).click();
  await page.getByRole('option', { name: 'Manual split', exact: true }).click();

  const inputA = dialog.getByLabel(`Amount for ${unitA.name}`, { exact: true });
  const inputB = dialog.getByLabel(`Amount for ${unitB.name}`, { exact: true });

  await inputA.fill('100');
  await inputB.fill('100');
  await expect(dialog.getByText(/Assign .*1,300/)).toBeVisible();
  await expect(submit).toBeDisabled();

  await inputA.fill('500');
  await inputB.fill('1000');
  await expect(submit).toBeEnabled();
  await expect(submit).toBeInViewport();
  const manualPost = page.waitForResponse((res) => res.url().endsWith('/api/sales/tranches') && res.request().method() === 'POST');

  await submit.click();
  const manualRes = await manualPost;

  expect(manualRes.status(), await manualRes.text()).toBe(201);
  expect(manualRes.request().postDataJSON()).toMatchObject({
    invoiceId: multiInv.invoiceId,
    allocationMode: 'manual',
    manualSplits: [
      { businessUnitId: unitA.id, amountMajor: '500.00' },
      { businessUnitId: unitB.id, amountMajor: '1000.00' },
    ],
  });
  await expect(dialog).toHaveCount(0);

  await multiRow.getByRole('button', { name: 'Pay', exact: true }).click();
  await dialog.getByRole('button', { name: /Full invoice/i }).click();
  await expect(dialog.getByLabel('Amount', { exact: true })).toHaveValue('2000.00');
  const fullPaid = page.waitForResponse((res) => res.url().endsWith('/api/sales/tranches') && res.request().method() === 'POST');

  await submit.click();
  expect((await fullPaid).status()).toBe(201);
  await expect(dialog).toHaveCount(0);
  await expect(multiRow.getByRole('button', { name: 'Pay', exact: true })).toHaveCount(0);

  await page.goto('/sales/receipts');
  await expect(page.getByText(unitB.name).first()).toBeVisible();
  await page.getByRole('button', { name: 'Receipt by Rows', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Receipt by Rows' }).getByRole('button', { name: /Division/i })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/sales/invoices');
  await singleRow.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(dialog.getByText(new RegExp(`Settling to ${unitA.name} only`))).toBeVisible();
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/sales/invoices/new');
  await expect(page.getByRole('columnheader', { name: 'Division', exact: true })).toBeVisible();

  await assertE2eTenantInvariants(request, 'invoice-pay-division-split');
  guard.assertClean();
});
