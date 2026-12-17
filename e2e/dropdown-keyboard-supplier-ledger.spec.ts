import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

async function post201<T>(request: APIRequestContext, path: string, data: object): Promise<T> {
  const res = await request.post('/api/' + path, {
    data,
    headers: { 'Idempotency-Key': crypto.randomUUID() },
  });

  expect(res.status(), await res.text()).toBe(201);

  return await res.json() as T;
}

async function exerciseAsyncMultiSelectArrows(page: Page, triggerName: string, searchLabel: string, prefix: string, first: string, second: string) {
  const trigger = page.getByRole('button', { name: triggerName, exact: true });

  await trigger.focus();
  await trigger.press('ArrowDown');
  const search = page.getByRole('combobox', { name: searchLabel });

  await expect(search).toBeFocused();
  await search.fill(prefix);
  const options = page.getByRole('option');

  await expect(options).toHaveCount(2);
  await expect(options.nth(0)).toHaveAttribute('data-focus', '');
  const firstId = await options.nth(0).getAttribute('id');

  expect(firstId).toBeTruthy();
  await expect(search).toHaveAttribute('aria-activedescendant', firstId ?? '');
  await search.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('data-focus', '');
  await search.press('Enter');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await search.press('ArrowUp');
  await expect(options.nth(0)).toHaveAttribute('data-focus', '');
  await search.press('Enter');
  await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');
  await search.press('Enter');
  await expect(options.nth(0)).toHaveAttribute('aria-selected', 'false');
  await search.press('Enter');
  await search.press('Escape');
  await expect(search).toBeHidden();
  await expect(trigger).toContainText(/2 /);
  await expect(trigger).not.toContainText(first + second);
}

test('Dropdown keyboard nav works across Invoices, Receipts and Purchases, and Supplier Ledger shows full payment and bill details', async ({ page, request }, info) => {
  const guard = attachBrowserErrorGuards(page);
  const suffix = crypto.randomUUID().slice(0, 6);
  const custPrefix = 'KeyCust ' + suffix;
  const supPrefix = 'KeySup ' + suffix;

  await enableModulesForE2e(request);
  const { today, businessUnits, bankAccounts, expenseAccounts } = await (await request.get('/api/purchases/overview?limit=1')).json() as {
    today: string;
    businessUnits: Array<{ id: string; name: string }>;
    bankAccounts: Array<{ id: string; code: string; name: string }>;
    expenseAccounts: Array<{ id: string; code: string; name: string }>;
  };
  const bankCode = bankAccounts.find((b) => b.code === '230902')?.code ?? bankAccounts[0]?.code ?? '230902';
  const expenseCode = expenseAccounts[0]?.code ?? '710101';

  let unitB = businessUnits[1];

  if (!unitB) {
    unitB = (await post201<{ businessUnit: { id: string; name: string } }>(request, 'masters/business-units', {
      code: 'KB' + suffix.slice(0, 4).toUpperCase(), name: 'Storage ' + suffix, priorityRank: 2,
    })).businessUnit;
  }

  const { customer: c1 } = await post201<{ customer: { id: string } }>(request, 'masters/customers', { businessName: custPrefix + ' Alpha' });
  const { customer: c2 } = await post201<{ customer: { id: string } }>(request, 'masters/customers', { businessName: custPrefix + ' Beta' });
  const { supplier: s1 } = await post201<{ supplier: { id: string } }>(request, 'masters/suppliers', { businessName: supPrefix + ' Alpha' });
  const { supplier: s2 } = await post201<{ supplier: { id: string } }>(request, 'masters/suppliers', { businessName: supPrefix + ' Beta' });
  const { product: p1 } = await post201<{ product: { id: string } }>(request, 'masters/products', {
    code: 'KS1-' + suffix, name: 'Key Panel ' + suffix, salePriceMajor: '1000', purchaseCostMajor: '400', defaultBusinessUnitId: businessUnits[0]?.id,
  });
  const { product: p2 } = await post201<{ product: { id: string } }>(request, 'masters/products', {
    code: 'KS2-' + suffix, name: 'Key Battery ' + suffix, salePriceMajor: '1200', purchaseCostMajor: '500', defaultBusinessUnitId: unitB.id,
  });

  await post201(request, 'accounting/journals', {
    entryDate: today, memo: 'Fund bank',
    lines: [{ accountCode: bankCode, debitMajor: '25000' }, { accountCode: '310101', creditMajor: '25000' }],
  });
  const { bill: bill1 } = await post201<{ bill: { id: string; billNumber: string } }>(request, 'purchases/bills', {
    supplierId: s1.id, billDate: today, notes: 'Bill note ' + suffix,
    lines: [
      { productId: p1.id, qty: 2, unitCostMajor: '400', taxRatePct: 0 },
      { productId: p2.id, qty: 1, unitCostMajor: '500', taxRatePct: 0 },
    ],
    expenseLines: [{ accountCode: expenseCode, description: 'Dock Freight ' + suffix, amountMajor: '100', taxRatePct: 0 }],
  });

  await post201(request, 'purchases/bills', {
    supplierId: s2.id, billDate: today,
    lines: [{ productId: p2.id, qty: 1, unitCostMajor: '500', taxRatePct: 0 }],
  });
  const { payment } = await post201<{ payment: { voucherNo: string } }>(request, 'purchases/payments', {
    supplierId: s1.id, billId: bill1.id, paymentDate: today, amountMajor: '600', whtMajor: '50',
    paymentMode: 'bank_transfer', bankAccountCode: bankCode, allocationMode: 'pro_rata', notes: 'Bank settlement ' + suffix,
  });

  expect(c1.id).not.toBe(c2.id);

  await page.goto('/sales/invoices');
  await exerciseAsyncMultiSelectArrows(page, 'All customers...', 'Search customer...', custPrefix, 'Alpha', 'Beta');
  await expect(page).toHaveURL(/customerIds=/);

  await page.goto('/sales/receipts');
  await exerciseAsyncMultiSelectArrows(page, 'All customers...', 'Search customer...', custPrefix, 'Alpha', 'Beta');
  await expect(page).toHaveURL(/customerIds=/);

  const quickNew = page.getByRole('button', { name: 'Quick Create' });

  await quickNew.focus();
  await quickNew.press('ArrowDown');
  await expect(page.getByRole('menu')).toBeVisible();
  const firstMenuItem = page.getByRole('menuitem').first();
  const secondMenuItem = page.getByRole('menuitem').nth(1);

  await expect(firstMenuItem).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(secondMenuItem).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(quickNew).toBeFocused();

  await page.goto('/purchases/bills');
  await exerciseAsyncMultiSelectArrows(page, 'All suppliers', 'Search supplier...', supPrefix, 'Alpha', 'Beta');
  await expect(page).toHaveURL(/supplierIds=/);
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await page.reload();
  await expect(page.getByRole('button', { name: 'All suppliers', exact: true })).toContainText('2 suppliers');

  await page.goto('/purchases/payments?supplierIds=' + s1.id);
  const payRow = page.locator('tbody tr').filter({ hasText: payment.voucherNo });

  await expect(payRow).toContainText(bill1.billNumber);
  await expect(payRow).toContainText(unitB.name);
  await expect(payRow).toContainText(bankCode);
  await expect(payRow).toContainText('Bank');

  await page.goto('/purchases/suppliers?q=' + encodeURIComponent(supPrefix + ' Alpha'));
  await page.getByRole('button', { name: supPrefix + ' Alpha' }).click();
  const dialog = page.getByRole('dialog');

  await expect(dialog).toContainText('Key Panel ' + suffix);
  await expect(dialog).toContainText('Dock Freight ' + suffix);
  await expect(dialog).toContainText('Cash 600.00 + WHT 50.00');
  await expect(dialog).toContainText(bill1.billNumber);
  await expect(dialog).toContainText(unitB.name);
  await expect(dialog).toContainText('Period Totals');
  await dialog.getByRole('button', { name: 'All Time' }).click();
  await expect(dialog).toContainText('Current open by Business Unit');
  await page.setViewportSize({ width: 1440, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ animations: 'disabled', path: info.outputPath('supplier-statement-light-1440.png') });

  await dialog.getByRole('button', { name: 'Detailed (Items)' }).click();
  await expect(dialog).not.toContainText('Dock Freight ' + suffix);
  await expect(dialog).toContainText('Cash 600.00 + WHT 50.00');
  await dialog.getByRole('button', { name: 'Detailed (Items)' }).click();
  await expect(dialog).toContainText('Dock Freight ' + suffix);

  const pdfRes = page.waitForResponse((res) => res.url().includes('/statement/pdf') && res.url().includes('detailed=1'));

  await dialog.getByRole('button', { name: 'Official PDF' }).click();
  expect((await pdfRes).status()).toBe(200);
  await dialog.getByRole('button', { name: 'Table' }).click();

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ animations: 'disabled', path: info.outputPath('supplier-statement-dark-375.png') });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  guard.assertClean();
});
