import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { assertE2eTenantInvariants, attachBrowserErrorGuards, withAllSmartModules } from './e2e-helpers.js';

async function allocateUnusedExpenseCode(request: APIRequestContext): Promise<string> {
  const res = await request.get('/api/accounting/accounts');

  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { accounts?: Array<{ code: string }> };

  expect(Array.isArray(body.accounts) && body.accounts.length > 0).toBe(true);
  const used = new Set((body.accounts ?? []).map((acct) => acct.code));

  for (let code = 599101; code <= 599999; code += 1) {
    const candidate = String(code);

    if (!used.has(candidate)) {
      return candidate;
    }
  }

  throw new Error('No unused 599xxx expense nominal codes available');
}

async function expectStockInAdjustmentRow(page: Page, voucherNo: string): Promise<void> {
  const row = page.locator('[data-page-content] table tbody tr').filter({
    has: page.locator('td').first().getByText(voucherNo, { exact: true }),
  });

  await expect(row).toHaveCount(1);
  await expect(row.locator('td').nth(0)).toHaveText(voucherNo);
  await expect(row.locator('td').nth(2)).toHaveText('Stock In');
  await expect(row.locator('td').nth(4)).toHaveText(/^(?:PKR|Rs\.?)\s*200(?:\.00)?$/);
}

test('UAT interactive: Chart of Accounts and Tax Rate creation persist across reload', async ({ page, request }) => {
  const restoreModules = await withAllSmartModules(request);

  try {
    const guard = attachBrowserErrorGuards(page);
    const suffix = crypto.randomUUID().slice(0, 4).toUpperCase();
    const acctCode = await allocateUnusedExpenseCode(request);
    const acctName = `UAT Supplies ${suffix}`;
    const taxCode = `UGST${suffix}`;
    const taxDesc = `UAT GST ${suffix}`;

    await page.goto('/accounts/chart');
    await page.getByRole('button', { name: /New Account/i }).click();

    const acctDialog = page.getByRole('dialog');

    await expect(acctDialog.getByRole('heading', { name: /Add Account/i })).toBeVisible();
    await acctDialog.getByLabel(/Account Code/i).fill(acctCode);
    await acctDialog.getByLabel(/Account Name/i).fill(acctName);
    await acctDialog.getByRole('button', { name: /Create Account|Save/i }).click();
    await expect(acctDialog).toHaveCount(0);
    await page.reload();
    await page.getByPlaceholder(/Search code or name/i).fill(acctName);
    await expect(page.getByText(acctName, { exact: true })).toBeVisible();

    const nextCode = await allocateUnusedExpenseCode(request);

    expect(nextCode).not.toBe(acctCode);

    await page.goto('/accounts/tax');
    await page.getByRole('button', { name: 'Add Tax Rate', exact: true }).click();

    const taxDialog = page.getByRole('dialog');

    await taxDialog.getByLabel(/^Code/i).fill(taxCode);
    await taxDialog.getByLabel(/^Description/i).fill(taxDesc);
    await taxDialog.getByRole('button', { name: /Save Tax Rate/i }).click();
    await expect(taxDialog).toHaveCount(0);
    await page.reload();
    await expect(page.locator('[data-page-content]').getByText(taxCode, { exact: true })).toBeVisible();
    guard.assertClean();
    await assertE2eTenantInvariants(request, 'uat-coa-tax');
  } finally {
    await restoreModules();
  }
});

test('UAT interactive: Workforce Staff, Sales Targets, Inventory Adjustments, and Governance persist', async ({ page, request }) => {
  const restoreModules = await withAllSmartModules(request);

  try {
    const guard = attachBrowserErrorGuards(page);
    const suffix = crypto.randomUUID().slice(0, 4).toUpperCase();
    const empCode = `UEMP-${suffix}`;
    const empName = `Salman ${suffix}`;
    const adjRef = `UAT-ADJ-${suffix}`;
    const taskTitle = `Follow up filing ${suffix}`;

    await page.goto('/accounts/staff');
    await page.getByRole('button', { name: 'Add Employee', exact: true }).click();

    const empDialog = page.getByRole('dialog');

    await empDialog.getByLabel(/Employee Code/i).fill(empCode);
    await empDialog.getByLabel(/Full Name/i).fill(empName);
    await empDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(empDialog).toHaveCount(0);
    await page.reload();
    await expect(page.locator('[data-page-content]').getByText(empName, { exact: true })).toBeVisible();

    await page.goto('/accounts/staff/targets');
    await page.getByRole('button', { name: 'Set Target', exact: true }).click();

    const targetDialog = page.getByRole('dialog');

    await targetDialog.getByRole('button', { name: /Salesperson/i }).click();
    await page.getByRole('option', { name: new RegExp(empName) }).click();
    await targetDialog.getByLabel(/Revenue Target/i).fill('543210');
    await targetDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(targetDialog).toHaveCount(0);

    const targetRow = page.locator('[data-page-content] table tbody').getByRole('row', { name: new RegExp(empName) });

    await expect(targetRow).toContainText('543,210');
    await page.reload();
    await expect(page.locator('[data-page-content] table tbody').getByRole('row', { name: new RegExp(empName) })).toContainText('543,210');

    await page.goto('/inventory/adjustments');
    await page.getByRole('button', { name: 'New Adjustment', exact: true }).click();

    const adjDialog = page.getByRole('dialog');

    await adjDialog.getByRole('combobox').first().click();
    await page.getByRole('option').first().click();
    await adjDialog.getByLabel(/^Quantity/i).fill('2');
    await adjDialog.getByLabel(/Unit Cost/i).fill('100');
    await adjDialog.getByLabel(/Reference/i).fill(adjRef);

    const [adjRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/inventory/adjustments') && res.request().method() === 'POST'),
      adjDialog.getByRole('button', { name: 'Save', exact: true }).click(),
    ]);

    expect(adjRes.status()).toBe(201);
    const adjBody = (await adjRes.json()) as { ok: boolean; voucherNo: string };

    expect(adjBody.voucherNo).toBeTruthy();
    await expect(adjDialog).toHaveCount(0);
    await expectStockInAdjustmentRow(page, adjBody.voucherNo);
    await page.reload();
    await expectStockInAdjustmentRow(page, adjBody.voucherNo);
    await assertE2eTenantInvariants(request, 'uat-stock-adjustment');

    await page.goto('/governance');
    const govContent = page.locator('[data-page-content]');

    await expect(govContent.getByRole('heading', { name: 'Task Center', exact: true })).toBeVisible();
    await govContent.locator('#task-title').fill(taskTitle);
    await govContent.locator('#task-desc').fill('UAT verification note');
    await govContent.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(govContent.getByText(taskTitle, { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-page-content]').getByText(taskTitle, { exact: true })).toBeVisible();
    await page.locator('[data-page-content]').getByRole('tab', { name: /Pending Approvals/i }).click();
    await expect(page.locator('[data-page-content]').getByRole('tab', { name: /Pending Approvals/i })).toHaveAttribute('aria-selected', 'true');
    guard.assertClean();
    await assertE2eTenantInvariants(request, 'uat-workforce-inventory-governance');
  } finally {
    await restoreModules();
  }
});
