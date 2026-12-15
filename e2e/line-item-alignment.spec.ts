import { expect, test, type Locator, type Page } from '@playwright/test';
import { attachBrowserErrorGuards } from './e2e-helpers.js';

interface Box {
  label: string;
  top: number;
  height: number;
  centerY: number;
}

async function readBox(label: string, locator: Locator): Promise<Box> {
  await expect(locator, `${label} should be visible`).toBeVisible();
  const box = await locator.boundingBox();

  expect(box, `${label} should have a bounding box`).not.toBeNull();
  const rect = box as NonNullable<typeof box>;

  return { label, top: rect.y, height: rect.height, centerY: rect.y + rect.height / 2 };
}

async function expectRowAligned(controls: Array<[string, Locator]>, maxDriftPx = 1) {
  for (const [label, locator] of controls) {
    await expect(locator, `${label} should be visible`).toBeVisible();
  }

  await expect.poll(async () => {
    const boxes = await Promise.all(controls.map(([label, locator]) => readBox(label, locator)));
    const [first, ...rest] = boxes;

    for (const item of rest) {
      const centerDrift = Math.abs(item.centerY - first.centerY);

      if (centerDrift > maxDriftPx) {
        return `${item.label} centerY (${item.centerY.toFixed(1)}) drifted ${centerDrift.toFixed(1)}px from ${first.label} (${first.centerY.toFixed(1)})`;
      }
    }

    return 'aligned';
  }, { timeout: 3000 }).toBe('aligned');
}

async function pickFirstOption(page: Page, combobox: Locator) {
  await combobox.focus();
  await expect(combobox).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('option').first()).toBeVisible();
  await combobox.press('ArrowDown');
  await combobox.press('Enter');
}

test('New Sales Invoice line items and receipt controls stay vertically aligned when stock context renders', async ({ page }) => {
  const guard = attachBrowserErrorGuards(page);

  await page.goto('/sales/invoices/new');
  await pickFirstOption(page, page.getByRole('combobox', { name: 'Customer', exact: true }));
  await pickFirstOption(page, page.getByRole('combobox', { name: 'Product line 1' }));

  const row = page.locator('tbody tr').first();

  await expect(row).toContainText(/Stock|\d/);
  await expectRowAligned([
    ['Product', page.getByRole('combobox', { name: 'Product line 1' })],
    ['Qty', page.getByLabel('Qty line 1')],
    ['Rate', page.getByLabel('Rate line 1')],
    ['Remove', row.getByRole('button', { name: 'Remove line' })],
  ]);

  await page.getByRole('button', { name: 'Batch & Division' }).click();
  await page.getByRole('button', { name: /More options/i }).click();
  await expectRowAligned([
    ['Product', page.getByRole('combobox', { name: 'Product line 1' })],
    ['Batch', row.getByRole('button', { name: /Lot|Batch/i })],
    ['Division', row.getByRole('button', { name: /Division/i })],
    ['Qty', page.getByLabel('Qty line 1')],
    ['Rate', page.getByLabel('Rate line 1')],
    ['Disc', page.getByLabel('Discount line 1')],
    ['Remove', row.getByRole('button', { name: 'Remove line' })],
  ]);

  await page.getByRole('radio', { name: 'Cash' }).click();
  const receiptGroup = page.getByRole('group', { name: 'Received into' });

  await expectRowAligned([
    ['Deposit Account', receiptGroup.getByLabel('Deposit Account')],
    ['Mode', receiptGroup.getByRole('button', { name: 'Mode' })],
    ['Amount', receiptGroup.getByLabel('Amount Received Now')],
    ['Full', receiptGroup.getByRole('button', { name: 'Full' })],
  ]);

  guard.assertClean();
});

test('Quotation Workbench, Supplier Bill, Purchase Order, and POS Rapid Entry lines stay aligned', async ({ page }) => {
  const guard = attachBrowserErrorGuards(page);

  await page.goto('/sales/quotations/edit');
  await pickFirstOption(page, page.getByRole('combobox', { name: 'Product line 1' }));
  await expectRowAligned([
    ['Quote Product', page.getByRole('combobox', { name: 'Product line 1' })],
    ['Quote Qty', page.getByLabel('Qty line 1')],
    ['Quote Rate', page.getByLabel('Rate line 1')],
    ['Quote Disc', page.getByLabel('Discount line 1')],
    ['Quote Remove', page.locator('tbody tr').first().getByRole('button', { name: 'Remove line' })],
  ]);

  await page.goto('/purchases/bills/new');
  const billRow = page.locator('tbody tr').first();

  await expectRowAligned([
    ['Bill Product', billRow.getByRole('combobox', { name: 'Product', exact: true })],
    ['Bill Qty', billRow.getByLabel('Qty', { exact: true })],
    ['Bill Cost', billRow.getByLabel('Unit cost', { exact: true })],
    ['Bill Batch', billRow.getByLabel(/Batch/i)],
    ['Bill Expiry', billRow.getByRole('button', { name: /Expiry/i })],
    ['Bill Warranty', billRow.getByLabel(/Warranty/i)],
    ['Bill Serial', billRow.getByLabel(/Serial/i)],
    ['Bill Remove', billRow.getByRole('button', { name: /Remove/i })],
  ]);

  await page.getByRole('button', { name: /More options/i }).click();
  await page.getByRole('button', { name: 'Add Expense Line' }).click();
  const expTable = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Account', exact: true }) });
  const expRow = expTable.locator('tbody tr').first();

  await expectRowAligned([
    ['Exp Account', expRow.getByRole('combobox', { name: 'Expense account' })],
    ['Exp Description', expRow.getByLabel('Description')],
    ['Exp Amount', expRow.getByLabel('Amount')],
    ['Exp Remove', expRow.getByRole('button', { name: /Remove/i })],
  ]);

  await page.goto('/purchases/orders');
  await page.getByRole('button', { name: 'New Purchase Order', exact: true }).click();
  const poDialog = page.getByRole('dialog');
  const poRow = poDialog.locator('tbody tr').first();

  await expectRowAligned([
    ['PO Product', poRow.getByRole('combobox')],
    ['PO Qty', poRow.getByLabel('PO qty 1')],
    ['PO Cost', poRow.getByLabel('PO unit cost 1')],
    ['PO Remove', poRow.getByRole('button', { name: /Remove/i })],
  ]);

  await page.goto('/pos');
  const posSearch = page.locator('[data-pos-search]');

  await posSearch.click();
  await posSearch.fill('Zero-Cycle');
  await expect(page.locator('#pos-rapid-search-listbox [role="option"]').first()).toBeVisible();
  await posSearch.press('Enter');

  const posRow = page.locator('tr[data-pos-rapid-row]').first();
  const posQty = posRow.locator('[data-pos-line-qty]');

  await posQty.fill('1.5');
  await expect(posRow.getByRole('alert')).toBeVisible();
  await expectRowAligned([
    ['POS Name', posRow.locator('td').nth(1).locator('span').first()],
    ['POS Qty', posQty],
    ['POS Rate', posRow.locator('[data-pos-line-rate]')],
    ['POS Remove', posRow.locator('[data-pos-line-control="remove"]')],
  ]);

  guard.assertClean();
});

test('Manual Journal and Stock Transfer drawer line items stay aligned', async ({ page }) => {
  const guard = attachBrowserErrorGuards(page);

  await page.goto('/accounts/journals?action=new');
  const jvDialog = page.getByRole('dialog');

  await expectRowAligned([
    ['JV Account', jvDialog.getByRole('combobox', { name: 'Account' }).first()],
    ['JV Debit', jvDialog.getByLabel('Debit').first()],
    ['JV Credit', jvDialog.getByLabel('Credit').first()],
    ['JV Remove', jvDialog.getByRole('button', { name: /Remove/i }).first()],
  ]);

  await page.goto('/inventory/warehouses');
  await page.getByRole('button', { name: /Transfer Stock/i }).click();
  const transferDialog = page.getByRole('dialog');

  await transferDialog.getByRole('button', { name: /Add Line|Add Item|Add Product/i }).click();
  await expectRowAligned([
    ['Transfer Product', transferDialog.getByRole('combobox', { name: 'Product' }).first()],
    ['Transfer Qty', transferDialog.getByLabel('Quantity').first()],
    ['Transfer Remove', transferDialog.getByRole('button', { name: /Remove/i }).first()],
  ]);

  guard.assertClean();
});
