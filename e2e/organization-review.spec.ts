import { expect, test, type Page } from '@playwright/test';

const reviewAsOf = '2026-12-11';
const queue = 'tezaccount_pos_offline_v3:shop:owner:sample';
const pending = JSON.stringify({ clientOfflineId: 'sample', payload: { saleDate: reviewAsOf, lines: [] }, queuedAt: reviewAsOf + 'T00:00:00Z', summaryTotal: 123 });

async function workspace(page: Page, reviewing = true, demo = false) {
  const errors: string[] = [];
  const requests: string[] = [];

  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(({ key, order }) => {
    localStorage.setItem('tezaccount_branch:shop', 'previous-branch');
    localStorage.setItem(key, order);
  }, { key: queue, order: pending });
  await page.route('**/api/**', async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;

    requests.push(req.method() + ' ' + path);

    if ((reviewing || demo) && req.headers()['x-branch-id'] === 'previous-branch') {
      errors.push(path + ' used a stale Branch');
    }

    const organization = {
      id: 'shop', name: 'Review Shop', slug: 'shop', baseCurrency: 'PKR', fiscalMode: 'off', businessUnitLabel: 'Unit',
      reviewAsOf: reviewing ? reviewAsOf : undefined, isolatedDemo: demo || undefined,
    };
    const customer = {
      id: 'buyer', accountNumber: 'B-1', name: reviewing ? 'Review buyer' : 'Ordinary buyer',
      status: 'active', termDays: 15, openBalance: 10,
    };
    const fixtures: Record<string, object> = {
      '/api/session': {
        authenticated: true, hasOrganization: true, devMode: false, organization, user: { id: 'owner', name: 'Test', email: 'test@example.test' },
        actorRole: 'owner', isOrgAdmin: true, canViewCost: true,
      },
      '/api/session/organizations': { organizations: [{ ...organization, isActive: true, isOrgAdmin: true }] },
      '/api/settings/organization': { ...organization, legalName: '', ntn: '', stn: '', phone: '', email: '', address: '', fbrPosId: '' },
      '/api/platform/overview': {
        subscription: { planCode: 'test', planName: 'Test', enabledAddons: [] },
        plans: [], integrations: [], outboundMessages: [], portalPayments: [], importBatches: [],
      },
      '/api/governance/overview': { members: [], roles: [], permissionCatalog: [], today: reviewAsOf },
      '/api/shell/summary': { atRiskLots: 0, branches: [] },
      '/api/masters': { businessUnits: [], customers: [], suppliers: [], products: [], categories: [], accounts: [], uoms: [] },
      '/api/khata/overview': { org: organization, today: reviewAsOf, customers: [], businessUnits: [] },
      '/api/settings/smart': { modules: {}, preferences: {}, favouriteReports: [] },
      '/api/sales/customers': { customers: [customer], totalCustomers: 1, totalOpenBalance: 10 },
      '/api/sales/customers/buyer/statement': { customer, rows: [], openByUnit: [], openingBalance: 10, closingBalance: 10 },
      '/api/sales/invoices': { invoices: [], customers: [], products: [], receipts: [], totalInvoices: 0 },
    };

    await route.fulfill({ json: fixtures[path] ?? {} });
  });

  return { errors, requests, enable: () => { reviewing = true; }, isolate: () => { demo = true; } };
}

test('review leaves the offline queue untouched on a direct POS visit and reconnect', async ({ page }) => {
  const { requests, errors } = await workspace(page);

  await page.goto('/pos');
  await expect(page.getByText('Read-only review', { exact: true })).toBeVisible();
  await expect(page.locator('time[datetime="' + reviewAsOf + '"]')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.getByRole('button', { name: 'View Sales Invoices' }).click();
  await expect(page).toHaveURL(/\/sales\/invoices/);
  expect(await page.evaluate(key => localStorage.getItem(key), queue)).toBe(pending);
  expect(requests.filter(r => r.startsWith('POST ') || r.includes('/api/pos/'))).toEqual([]);
  expect(errors).toEqual([]);
});

test('review keeps the Customer statement and blocks edits, receipts and deep-linked creation on mobile', async ({ page }) => {
  const { errors } = await workspace(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/sales/customers?action=new');
  await expect(page.getByText('Review buyer')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New Customer' })).toHaveCount(0);
  await page.getByRole('row').filter({ hasText: 'Review buyer' }).getByRole('button', { name: /Actions|More/i }).click();
  await expect(page.getByRole('menuitem', { name: 'Statement', exact: true })).toBeEnabled();
  await expect(page.getByRole('menuitem', { name: 'Edit', exact: true })).toBeDisabled();
  await expect(page.getByRole('menuitem', { name: 'Receipt', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.goto('/sales/invoices/new');
  await expect(page.getByRole('button', { name: 'Reports', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'View Sales Invoices' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  expect(errors).toEqual([]);
});

test('revalidates the session and drops stale Customer data when the same Organization enters review', async ({ page }) => {
  const { enable } = await workspace(page, false);

  await page.goto('/sales/customers');
  await expect(page.getByText('Ordinary buyer')).toBeVisible();
  await expect(page.getByRole('button', { name: 'New Customer' })).toBeEnabled();
  await expect(page.getByText('Read-only review')).toHaveCount(0);
  enable();
  await page.context().setOffline(true);
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('Read-only review')).toBeVisible();
  await expect(page.getByText('Review buyer')).toBeVisible();
  await expect(page.getByText('Ordinary buyer')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New Customer' })).toHaveCount(0);
});

test('review keeps statement PDF controls and removes WhatsApp and clipboard sharing', async ({ page }) => {
  const { errors } = await workspace(page);

  await page.route('**/api/sales/customers/buyer/statement/pdf**', route => route.fulfill({
    contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF',
  }));
  await page.goto('/sales/customers');
  await page.getByRole('row').filter({ hasText: 'Review buyer' }).getByRole('button', { name: /Actions|More/i }).click();
  await page.getByRole('menuitem', { name: 'Statement', exact: true }).click();
  const dialog = page.getByRole('dialog');

  await expect(dialog.getByText('Review buyer')).toBeVisible();
  await dialog.getByRole('button', { name: 'Vector PDF' }).click();
  await expect(dialog.getByRole('button', { name: 'Download PDF' })).toBeEnabled();
  await expect(dialog.getByRole('button', { name: /WhatsApp|Copy Summary/ })).toHaveCount(0);
  await expect(page.locator('a[href*="wa.me"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a previously writable POS tab revalidates the session before syncing an order', async ({ page }) => {
  const { enable, requests, errors } = await workspace(page, false);

  await page.goto('/pos');
  await expect(page.locator('[data-pos-search]')).toBeVisible();
  enable();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('Read-only review')).toBeVisible();
  await expect(page.locator('[data-pos-search]')).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), queue)).toBe(pending);
  expect(requests).not.toContain('POST /api/pos/checkout');
  expect(errors).toEqual([]);
});

test('isolated demo keeps local Customer edits and statement downloads without external sharing', async ({ page }) => {
  const { errors } = await workspace(page, false, true);

  await page.route('**/api/sales/customers/buyer/statement/pdf**', route => route.fulfill({
    contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF',
  }));
  await page.goto('/sales/customers');
  await expect(page.getByRole('button', { name: 'New Customer' })).toBeEnabled();
  await expect(page.getByText('Read-only review')).toHaveCount(0);
  await page.getByRole('row').filter({ hasText: 'Ordinary buyer' }).getByRole('button', { name: /Actions|More/i }).click();
  await expect(page.getByRole('menuitem', { name: 'Edit', exact: true })).toBeEnabled();
  await page.getByRole('menuitem', { name: 'Statement', exact: true }).click();
  const dialog = page.getByRole('dialog');

  await expect(dialog.getByText('Ordinary buyer')).toBeVisible();
  await dialog.getByRole('button', { name: 'Vector PDF' }).click();
  await expect(dialog.getByRole('button', { name: 'Download PDF' })).toBeEnabled();
  await expect(dialog.getByRole('button', { name: /WhatsApp|Copy Summary/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('isolated demo leaves previous carts and orders untouched even on a same-ID session change', async ({ page }) => {
  const { isolate, requests, errors } = await workspace(page, false);

  await page.addInitScript(order => {
    localStorage.setItem('tezaccount_pos_offline_queue_v2', '[' + order + ']');
    sessionStorage.setItem('tezaccount_pos_cart_v2:shop', JSON.stringify({ cart: [], draft: { notes: 'Old cart' } }));
  }, pending);
  await page.goto('/pos');
  await expect(page.locator('[data-pos-search]')).toBeVisible();
  await expect(page.getByText(/Saved by an older version/)).toBeVisible();
  isolate();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText(/Saved by an older version/)).toHaveCount(0);
  await expect(page.locator('[data-pos-search]')).toBeVisible();
  await expect(page.getByText('Read-only review')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Sync Queue/ })).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  expect(await page.evaluate(key => localStorage.getItem(key), queue)).toBe(pending);
  expect(await page.evaluate(() => sessionStorage.getItem('tezaccount_pos_cart_v2:shop'))).toContain('Old cart');
  expect(await page.evaluate(() => sessionStorage.getItem('tezaccount_pos_cart_v2:shop:isolated-demo'))).not.toContain('Old cart');
  expect(requests).not.toContain('POST /api/pos/checkout');
  expect(errors).toEqual([]);
});

test('isolated demo keeps local settings and excludes import and team administration', async ({ page }) => {
  const { errors, requests } = await workspace(page, false, true);

  for (const tab of ['import-plan', 'users-roles']) {
    await page.goto('/settings?settingsTab=' + tab);
    await expect(page.getByRole('button', { name: 'Smart Settings', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('button', { name: /Import Data & Plan|Users & Roles|Add Team Member/ })).toHaveCount(0);
  }

  expect(requests.filter(path => /api\/(governance|platform)\//.test(path))).toEqual([]);
  expect(errors).toEqual([]);
});

for (const demo of [true, false]) {
  test('Company profile respects delivery and write scope in ' + (demo ? 'isolated demo' : 'ordinary books'), async ({ page }) => {
    const { errors } = await workspace(page, false, demo);

    await page.goto('/settings?settingsTab=business');
    const save = page.getByRole('button', { name: 'Save Company Profile' });

    await expect(save).toBeEnabled();
    await expect(page.getByText('FBR Digital Invoicing Mode', { exact: true })).toHaveCount(demo ? 0 : 1);
    const written = page.waitForRequest(req => req.method() === 'PATCH' && req.url().endsWith('/api/settings/organization'));

    await save.click();
    const req = await written;

    expect(req.headers()['x-tezaccount-demo']).toBe(demo ? '1' : undefined);
    expect(req.postDataJSON()).toMatchObject({ fiscalMode: 'off', fbrPosId: null });
    expect(errors).toEqual([]);
  });
}

test('isolated demo explains restricted deep links without requesting unavailable data', async ({ page }) => {
  const { errors, requests } = await workspace(page, false, true);

  for (const path of ['/governance', '/accounts/staff/recurring']) {
    await page.goto(path);
    await expect(page.getByText('This page is unavailable in the isolated demo.')).toBeVisible();
  }

  expect(requests.filter(path => /governance\/tasks|recurring\/overview/.test(path))).toEqual([]);
  expect(errors).toEqual([]);
});
