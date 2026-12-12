import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { addDaysIso } from '../packages/accounting-core/src/index.js';
import { previewFx, submitPartyFx } from '../apps/api/src/modules/fx/fx-party.service.js';
import { todayPktIsoDate } from '../apps/web/src/app/format-date.js';
import {
  assertE2eTenantInvariants, attachBrowserErrorGuards, enableModulesForE2e, getActiveOrgId, getE2eAppDb,
} from './e2e-helpers.js';

async function opening(request: APIRequestContext, name: string) {
  await enableModulesForE2e(request);

  const supplier = await request.post('/api/masters/suppliers', { data: { businessName: name } });
  const party = await supplier.json();
  const product = await request.post('/api/masters/products', {
    data: { code: 'FX-' + crypto.randomUUID().slice(0, 6), name: 'Router', salePriceMajor: '35000', purchaseCostMajor: '28000' },
  });
  const productId = (await product.json()).product.id as string;
  const supplierId = party.supplier.id as string;
  const bill = await request.post('/api/purchases/bills', {
    headers: { 'Idempotency-Key': crypto.randomUUID() },
    data: {
      supplierId, billDate: todayPktIsoDate(), currencyCode: 'USD', exchangeRate: '280',
      lines: [{ productId, qty: 1, unitCostMajor: '100', taxRatePct: 0 }],
    },
  });

  expect(bill.status(), await bill.text()).toBe(201);

  return supplierId;
}

async function changeMode(page: Page, mode: string) {
  const dialog = page.getByRole('dialog');

  await dialog.getByRole('button', { name: 'Change policy' }).click();
  await dialog.getByLabel('Organization policy').click();
  await page.getByRole('option', { name: mode }).click();
  await dialog.getByRole('button', { name: 'Save policy' }).click();
  await expect(dialog.locator('strong').filter({ hasText: mode })).toBeVisible();
}

for (const width of [375, 1440]) {
  test('Supplier preview, delayed double submission and separate Customer policy at ' + width, async ({ page, request }, info) => {
    const guard = attachBrowserErrorGuards(page);
    const name = 'Seaport ' + width;
    const submissions: string[] = [];

    await opening(request, name);
    await page.route('**/api/fx/party/submit', async route => {
      submissions.push(route.request().postData() ?? '');
      await new Promise(resolve => setTimeout(resolve, 220));
      await route.continue();
    });
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    await page.emulateMedia({ colorScheme: width === 375 ? 'dark' : 'light' });
    await page.goto('/accounts/currencies');

    const dialog = page.getByRole('dialog');
    const supplier = page.getByRole('button', { name: 'Supplier Revaluation' });

    await supplier.press('Enter');
    await changeMode(page, 'Preview only');
    await dialog.getByRole('checkbox', { name: new RegExp(name) }).press('Space');
    await dialog.getByLabel(/Closing rate override/).fill('285');
    await dialog.getByRole('button', { name: 'Preview revaluation' }).click();
    await expect(dialog.getByText('-500.00', { exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Confirm and post' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button', { name: 'Customer Revaluation' }).click();
    await expect(dialog.getByText('Preview and post', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await supplier.click();
    await changeMode(page, 'Preview and post');
    await dialog.getByLabel(/Search open balances/).fill(name);
    await dialog.getByRole('checkbox', { name: new RegExp(name) }).check();
    await dialog.getByLabel(/Closing rate override/).fill('286.01');
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 9000 });
    await dialog.getByLabel(/Closing rate override/).scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('fx-selection-' + width + '.png') });
    await dialog.getByRole('button', { name: 'Preview revaluation' }).click();
    await expect(dialog.getByText('-601.00', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Edit selection' }).click();
    await dialog.getByLabel(/Closing rate override/).fill('285');
    await dialog.getByRole('button', { name: 'Preview revaluation' }).press('Enter');
    await expect(dialog.getByText('-500.00', { exact: true })).toBeVisible();
    await expect(dialog.getByText('-28,500.00', { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath('fx-preview-' + width + '.png') });
    await dialog.getByRole('button', { name: 'Confirm and post' }).dblclick();
    await expect(dialog).toHaveCount(0);
    expect(submissions).toHaveLength(1);
    await assertE2eTenantInvariants(request, 'selected-supplier-' + width);
    guard.assertClean();
  });
}

test('approve another member’s exact Supplier proposal after reload', async ({ request, page }, info) => {
  const guard = attachBrowserErrorGuards(page);
  const db = getE2eAppDb();
  const organizationId = await getActiveOrgId(request);
  const supplierId = await opening(request, 'Alpine Exports');
  const org = await (await request.get('/api/governance/overview')).json();
  const roleId = org.roles.find((r: { name: string }) => /manager/i.test(r.name))?.id;
  const member = await request.post('/api/governance/members', {
    data: { name: 'FX reviewer', email: 'fx-decision@example.test', roleId },
  });

  expect(member.status(), await member.text()).toBe(201);

  const actorId = (await member.json()).member.userId as string;
  const day = todayPktIsoDate();
  const selection = {
    partyType: 'supplier' as const, partyIds: [supplierId], revaluationDate: day,
    reversalDate: addDaysIso(day, 1), closingRates: { USD: '287' },
  };

  await page.goto('/accounts/currencies');

  const supplier = page.getByRole('button', { name: 'Supplier Revaluation' });

  await supplier.click();
  await changeMode(page, 'Independent approval');

  const { fingerprint } = await previewFx(db, organizationId, selection);

  await submitPartyFx(db, { organizationId, actorId, idempotencyKey: crypto.randomUUID() }, { selection, fingerprint });
  await page.reload();
  await supplier.click();

  const dialog = page.getByRole('dialog');

  await dialog.locator('summary').filter({ hasText: 'Alpine Exports' }).click();
  await expect(dialog.getByText('-700.00', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Confirm rejection' })).toBeDisabled();
  await dialog.getByLabel('Reason for rejection').fill('Check the rate');
  await expect(dialog.getByRole('button', { name: 'Confirm rejection' })).toBeEnabled();
  await dialog.locator('details').getByRole('button', { name: 'Cancel' }).click();
  await page.screenshot({ path: info.outputPath('fx-approval.png') });
  await dialog.getByRole('button', { name: 'Approve and post' }).click();
  await expect(dialog.locator('summary')).toHaveCount(0);
  await changeMode(page, 'Preview and post');
  await page.keyboard.press('Escape');
  await assertE2eTenantInvariants(request, 'approved-supplier');
  guard.assertClean();
});

test('month-end requires preview and deliberate confirmation', async ({ request, page }) => {
  const guard = attachBrowserErrorGuards(page);

  await opening(request, 'Month-end supplier');
  await page.goto('/accounts/currencies');
  await page.getByRole('button', { name: 'Month-End Auto Reval' }).click();

  const dialog = page.getByRole('dialog');

  await dialog.getByLabel(/Closing Rate Override \(USD/).fill('286');
  await expect(dialog.getByRole('button', { name: 'Confirm and post' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Preview revaluation' }).click();
  await expect(dialog.getByText('Month-end supplier', { exact: true })).toBeVisible();
  await expect(dialog.getByText('-600.00', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Confirm and post' }).click();
  await expect(dialog).toHaveCount(0);
  await assertE2eTenantInvariants(request, 'month-end-confirmed');
  guard.assertClean();
});
