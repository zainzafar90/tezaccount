import { expect, test, type APIRequestContext } from '@playwright/test';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

async function post201<T>(request: APIRequestContext, path: string, data: object, idem = false): Promise<T> {
  const res = await request.post('/api/' + path, {
    data,
    headers: idem ? { 'Idempotency-Key': crypto.randomUUID() } : undefined,
  });

  expect(res.status(), await res.text()).toBe(201);

  return await res.json() as T;
}

test('BatchInvoiceDrawer preserves pinned product rate and CreditOffsetDrawer searches open invoices server-side', async ({ page, request }) => {
  const guard = attachBrowserErrorGuards(page);
  const suffix = crypto.randomUUID().slice(0, 6).toUpperCase();

  await enableModulesForE2e(request);

  const overview = (await (await request.get('/api/purchases/overview?limit=1')).json()) as {
    today: string;
    businessUnits: Array<{ id: string }>;
    bankAccounts: Array<{ code: string }>;
  };
  const unitId = overview.businessUnits[0]?.id ?? '';
  const cashCode = overview.bankAccounts[0]?.code ?? '';
  const today = overview.today;

  const { customer } = await post201<{ customer: { id: string; accountNumber: string; businessName: string } }>(
    request,
    'masters/customers',
    { businessName: `BatchPin Buyer ${suffix}`, accountNumber: `ACC-${suffix}`, termDays: 15 }
  );

  /* Seed 61 fillers to push ZZZ past 60 */
  for (let batch = 0; batch < 7; batch += 1) {
    const start = batch * 10;
    const count = Math.min(10, 61 - start);

    await Promise.all(
      Array.from({ length: count }, (_, idx) => {
        const n = String(start + idx).padStart(2, '0');

        return post201(request, 'masters/products', {
          code: `AAA-${suffix}-${n}`,
          name: `Filler ${suffix} ${n}`,
          productType: 'service',
          salePriceMajor: '100',
          defaultBusinessUnitId: unitId,
        });
      })
    );
  }

  const pinnedSku = `SKU-${suffix}`;
  const pinnedCode = `ZZZ-${suffix}`;
  const { product: pinnedProduct } = await post201<{ product: { id: string } }>(request, 'masters/products', {
    code: pinnedCode,
    name: `Pinned Motor ${suffix}`,
    sku: pinnedSku,
    productType: 'service',
    salePriceMajor: '4321',
    defaultBusinessUnitId: unitId,
  });

  const paidInv = await post201<{ invoiceId: string; invoiceNumber: string }>(
    request,
    'sales/invoices',
    {
      customerId: customer.id,
      invoiceDate: today,
      lines: [{ productId: pinnedProduct.id, businessUnitId: unitId, qty: 1, unitPriceMajor: '2000', taxRatePct: 0 }],
    },
    true
  );

  await post201(
    request,
    'sales/tranches',
    {
      customerId: customer.id,
      invoiceId: paidInv.invoiceId,
      paymentDate: today,
      amountMajor: 2000,
      paymentMode: 'cash',
      bankAccountCode: cashCode,
      allocationMode: 'pro_rata',
    },
    true
  );

  const creditRes = await post201<{ credit: { id: string; creditNumber: string } }>(
    request,
    'sales/credits',
    {
      invoiceId: paidInv.invoiceId,
      creditDate: today,
      restockType: 'good_stock',
      lines: [{ productId: pinnedProduct.id, qty: 0.5 }],
    },
    true
  );

  const openInv = await post201<{ invoiceId: string; invoiceNumber: string }>(
    request,
    'sales/invoices',
    {
      customerId: customer.id,
      invoiceDate: today,
      lines: [{ productId: pinnedProduct.id, businessUnitId: unitId, qty: 1, unitPriceMajor: '3000', taxRatePct: 0 }],
    },
    true
  );

  const unpaginatedRegisterCalls: string[] = [];

  page.on('request', (req) => {
    const url = new URL(req.url());

    if (url.pathname === '/api/sales/invoices' && req.method() === 'GET' && !url.searchParams.has('limit')) {
      unpaginatedRegisterCalls.push(req.url());
    }
  });

  await page.goto('/sales/invoices');
  await page.getByRole('button', { name: 'Batch Invoices', exact: true }).click();

  const batchDialog = page.getByRole('dialog', { name: 'Batch Sales Invoices' });
  const customerInput = batchDialog.getByRole('combobox', { name: 'Customer' });

  await expect(customerInput).toBeVisible();
  expect(unpaginatedRegisterCalls).toEqual([]);

  await customerInput.click();
  await customerInput.fill(customer.businessName);
  const custOption = page.getByRole('option', { name: new RegExp(customer.businessName) });

  await expect(custOption).toContainText(`ACC-${suffix}`);
  await custOption.click();

  const productInput = batchDialog.getByRole('combobox', { name: 'Product' });

  await productInput.click();
  await productInput.fill(pinnedCode);
  const prodOption = page.getByRole('option', { name: new RegExp(pinnedCode) });

  await expect(prodOption).toContainText(pinnedSku);
  await prodOption.click();

  const rateInput = batchDialog.getByLabel('Rate', { exact: true });

  await expect(rateInput).toHaveAttribute('placeholder', '4321');

  /* Reselect pinned option; rate must persist */
  await batchDialog.getByRole('button', { name: 'Toggle options' }).nth(1).click();
  await page.getByRole('option', { name: new RegExp(pinnedCode) }).click();
  await expect(rateInput).toHaveAttribute('placeholder', '4321');

  const batchPosted = page.waitForResponse((res) => res.url().endsWith('/api/sales/invoices/batch') && res.request().method() === 'POST');

  await batchDialog.getByRole('button', { name: /Post 1 Invoice/i }).click();
  expect((await batchPosted).status()).toBe(201);
  await expect(batchDialog).toHaveCount(0);

  /* Test CreditOffsetDrawer server-side search */
  await page.goto('/sales/returns');

  const creditRow = page.getByRole('row').filter({ hasText: creditRes.credit.creditNumber });

  await expect(creditRow).toBeVisible();
  await creditRow.getByRole('button', { name: /Actions|More/i }).click();

  const initialOffsetFetch = page.waitForResponse((res) => {
    const url = new URL(res.url());

    return url.pathname === '/api/sales/invoices'
      && url.searchParams.get('statusFilter') === 'open'
      && url.searchParams.get('slim') === '1'
      && url.searchParams.get('limit') === '50';
  });

  await page.getByRole('menuitem', { name: 'Apply Credit to Invoice', exact: true }).click();
  expect((await initialOffsetFetch).status()).toBe(200);

  const offsetDialog = page.getByRole('dialog', { name: new RegExp(creditRes.credit.creditNumber) });
  const targetInput = offsetDialog.getByRole('combobox', { name: 'Target Open Invoice' });
  const searchFetch = page.waitForResponse((res) => {
    const url = new URL(res.url());

    return url.pathname === '/api/sales/invoices'
      && url.searchParams.get('q') === openInv.invoiceNumber
      && url.searchParams.get('limit') === '50'
      && url.searchParams.get('slim') === '1';
  });

  await targetInput.click();
  await targetInput.fill(openInv.invoiceNumber);
  expect((await searchFetch).status()).toBe(200);
  await page.getByRole('option', { name: new RegExp(openInv.invoiceNumber) }).click();

  const offsetPost = page.waitForResponse((res) => res.url().includes(`/api/sales/credits/${creditRes.credit.id}/offset`) && res.request().method() === 'POST');

  await offsetDialog.getByRole('button', { name: 'Apply Credit', exact: true }).click();
  expect((await offsetPost).status()).toBe(201);
  await expect(offsetDialog).toHaveCount(0);

  guard.assertClean();
});
