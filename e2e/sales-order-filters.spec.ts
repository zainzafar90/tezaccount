import { expect, test } from '@playwright/test';
import { assertE2eTenantInvariants, attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';
import { clickRowAction, rowActionCount } from './row-action-helpers.js';

test('Sales Orders keep scoped filters across reload, quotations and dispatch', async ({ page, request }) => {
  const guard = attachBrowserErrorGuards(page);
  const suffix = crypto.randomUUID().slice(0, 8);
  const name = 'Order dealer ' + suffix;
  const date = new Date().toISOString().slice(0, 10);
  const mobile = '03' + String(Date.now()).slice(-9);
  const pipelineReads: string[] = [];

  page.on('request', req => {
    if (req.method() === 'GET' && new URL(req.url()).pathname === '/api/sales/pipeline') {
      pipelineReads.push(req.url());
    }
  });

  async function post<T>(path: string, data: object): Promise<T> {
    const response = await request.post('/api/' + path, { data, headers: { 'Idempotency-Key': crypto.randomUUID() } });

    expect(response.status(), await response.text()).toBe(201);

    return await response.json() as T;
  }

  await enableModulesForE2e(request);

  const { customer } = await post<{ customer: { id: string } }>('masters/customers', { businessName: name, mobile });
  const { product } = await post<{ product: { id: string } }>('masters/products', {
    code: 'SO-' + suffix, name: 'Order Part ' + suffix, salePriceMajor: '102.01', purchaseCostMajor: '30',
  });

  await post('inventory/adjustments', {
    productId: product.id, date, direction: 'in', qty: 1, unitCostMajor: '30',
  });

  const create = (qty: number) => post<{ document: { docNumber: string } }>('sales/pipeline', {
    docType: 'SO', customerId: customer.id, docDate: date, reference: 'EXT-' + suffix, notes: 'Collect ' + suffix + '-' + qty,
    lines: [{ productId: product.id, qty, unitPriceMajor: '102.01', taxPct: 0 }],
  });
  const first = (await create(1)).document.docNumber;
  const second = (await create(2)).document.docNumber;
  const search = page.getByPlaceholder(/Search order #/);
  const customers = page.getByRole('button', { name: 'All customers...' });
  const dispatches = () => rowActionCount(page, 'Dispatch');
  const dispatch = { click: () => clickRowAction(page, 'Dispatch') };
  const pick = async (label: string, option: string) => {
    await page.getByLabel(label, { exact: true }).click();
    const clear = page.getByRole('button', { name: 'Any Status', exact: true });

    if (await clear.isVisible()) {
      await clear.click();
    }

    await page.getByRole('option', { name: option, exact: true }).click();
    await page.keyboard.press('Escape');
  };

  await page.goto('/sales/orders?dateFrom=' + date + '&dateTo=' + date + '&q=' + mobile + '&page=10');
  await expect.poll(dispatches).toBe(2);
  await expect(page).not.toHaveURL(/page=10/);
  await customers.click();
  await page.getByLabel('Search customer...').fill(suffix);
  await page.getByRole('option', { name: new RegExp(suffix) }).click();
  await page.keyboard.press('Escape');
  await pick('Status', 'Open');
  await page.getByRole('button', { name: 'Total', exact: true }).click();
  await page.getByRole('button', { name: 'Total', exact: true }).click();
  await expect(page).toHaveURL(/sortDir=asc/);
  await search.fill('Collect ' + suffix);
  await expect(page.getByText(/Collect /).filter({ hasText: suffix }).first()).toHaveText('Collect ' + suffix + '-1');
  await page.getByRole('button', { name: 'More filters' }).click();
  await page.getByLabel('Doc No.').fill('EXT-' + suffix);
  await page.getByLabel('Number from').fill(first);
  await page.getByLabel('Number to').fill(second);
  await page.getByLabel('Minimum amount').fill('102.01');
  await page.getByLabel('Maximum amount').fill('102.01');
  await expect(page.getByLabel('Minimum balance')).toHaveCount(0);
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect.poll(dispatches).toBe(1);
  await page.reload();
  await expect(customers).toContainText(name);
  await expect(page.getByText(first, { exact: false })).toBeVisible();
  await expect(page.getByText(second, { exact: false })).toHaveCount(0);
  await page.getByRole('button', { name: /^Quotations \(/ }).click();
  await expect(page.getByRole('heading', { name: 'Quotations' })).toBeVisible();
  await page.getByRole('button', { name: /^Sales Orders \(/ }).click();
  await expect(search).toHaveValue('Collect ' + suffix);
  await dispatch.click();
  const dialog = page.getByRole('dialog', { name: 'Issue Goods Dispatch Note' });

  await expect(dialog).toContainText('Order Part ' + suffix);
  await dialog.getByLabel('Notes').fill('Deliver by van');
  await dialog.getByRole('button', { name: 'Drafts' }).click();
  const drafts = page.getByRole('dialog', { name: 'Drafts', exact: true });

  await drafts.getByLabel('Name for saved work').fill(name);
  await drafts.getByRole('button', { name: 'Save draft' }).click();
  await expect(drafts).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await dispatch.click();
  await dialog.getByRole('button', { name: 'Drafts' }).click();
  await drafts.getByRole('listitem').filter({ hasText: name }).getByText('Resume').click();
  await drafts.getByRole('button', { name: 'Confirm' }).click();
  await expect(dialog.getByLabel('Notes')).toHaveValue('Deliver by van');
  await dialog.getByRole('button', { name: 'Confirm dispatch' }).click();
  await expect(page.getByText('No sales orders yet.')).toBeVisible();
  await pick('Status', 'Dispatched');
  await expect(page.getByText(first, { exact: false }).first()).toBeVisible();
  await expect(page.getByText('Deliver by van')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Goods Dispatch Notes' })).toBeVisible();
  await assertE2eTenantInvariants(request, 'sales-orders-dispatched');
  await expect.poll(dispatches).toBe(0);
  await clickRowAction(page, 'Void dispatch');
  await page.getByLabel('Audit Reason').fill('Returned undelivered');
  await page.getByRole('button', { name: /Confirm Void/ }).click();
  await expect(page.getByText('No sales orders yet.')).toBeVisible();
  await pick('Status', 'Open');
  await expect(page.getByText('Voided on', { exact: false })).toBeVisible();
  await dispatch.click();
  await dialog.getByRole('button', { name: 'Confirm dispatch' }).click();
  await expect(page.getByText('No sales orders yet.')).toBeVisible();
  await pick('Status', 'Dispatched');

  await clickRowAction(page, 'Invoice');
  await expect(page.getByText('No sales orders yet.')).toBeVisible();
  await pick('Status', 'Completed');
  await expect(page.getByText(first, { exact: false }).first()).toBeVisible();
  await expect.poll(() => rowActionCount(page, 'Void dispatch')).toBe(0);
  await expect.poll(() => rowActionCount(page, 'Invoice')).toBe(0);
  await expect.poll(dispatches).toBe(0);
  expect(pipelineReads).toEqual([]);
  await assertE2eTenantInvariants(request, 'sales-orders-filtered');
  guard.assertClean();
});
