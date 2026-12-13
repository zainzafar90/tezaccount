import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { attachBrowserErrorGuards } from './e2e-helpers.js';

async function createService(request: APIRequestContext) {
  const code = 'SVC-' + crypto.randomUUID().slice(0, 7);
  const response = await request.post('/api/masters/products', {
    data: { code, name: 'Repair ' + code, salePriceMajor: '12.01', productType: 'service' },
  });

  expect(response.ok(), await response.text()).toBeTruthy();

  return code;
}

async function chooseProduct(page: Page) {
  const search = page.locator('[data-entry-row] input[role=combobox]').first();

  await search.fill('ACC-PD');
  await expect(page.getByRole('option').filter({ hasText: 'ACC-PD' }).first()).toBeVisible();
  await search.press('Enter');
}

for (const route of ['/sales/invoices/new', '/sales/quotations/edit', '/purchases/bills/new', '/purchases/orders?action=new']) {
  test('Tab appends one line and opens the product picker on ' + route, async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.goto(route);
    await chooseProduct(page);
    const first = page.locator('[data-entry-row]').first();
    const qty = first.locator('[data-quantity]');
    const end = first.locator('[data-line-end]').first();

    await expect(qty).toBeFocused();
    await qty.fill('2');
    await qty.press('Tab');

    if (route.includes('/purchases/')) {
      await end.fill('50');
    }

    await end.dispatchEvent('keydown', { key: 'Tab', isComposing: true });
    await expect(page.locator('[data-entry-row]')).toHaveCount(1);
    await end.press('Tab');
    const second = page.locator('[data-entry-row]').nth(1).getByRole('combobox').first();

    await expect(second).toBeFocused();
    await expect(second).toHaveAttribute('aria-expanded', 'true');
    await second.press('Escape');
    await end.press('Tab');
    await expect(second).toBeFocused();
    await expect(page.locator('[data-entry-row]')).toHaveCount(2);
    guard.assertClean();
  });
}

test('Rapid Entry guards a draft, skips or edits Rate and quotes service products exactly', async ({ page, request }) => {
  const guard = attachBrowserErrorGuards(page);
  const code = await createService(request);
  const secondCode = await createService(request);

  await page.goto('/pos');
  await page.getByRole('button', { name: 'Rapid Entry' }).click();

  const product = page.locator('#pos-rapid-product');
  const line = page.getByRole('region', { name: 'Rapid Entry' });
  const qty = line.getByLabel('Qty');
  const select = async (term: string) => {
    await expect(product).toBeFocused();
    await expect(product).toHaveAttribute('aria-expanded', 'true');
    await product.fill(term);
    await expect(page.getByRole('option').filter({ hasText: term }).first()).toBeVisible();
    await product.press('Enter');
    await expect(qty).toBeFocused();
  };

  await select(code);
  await qty.fill('3');
  await qty.press('Tab');
  await expect(line.getByText('36.03')).toBeVisible();
  await expect(product).toBeFocused();
  await line.getByLabel('Edit rate').check();
  await product.focus();
  await select(secondCode);
  await expect(page.getByRole('button', { name: 'Catalog', exact: true })).toBeDisabled();
  await page.keyboard.press('F9');
  await expect(line.getByRole('row')).toHaveCount(2);
  await qty.press('Tab');
  const rate = line.getByLabel('Rate', { exact: true });

  await expect(rate).toBeFocused();
  await rate.fill('1.999');
  await rate.press('Tab');
  await expect(rate).toBeFocused();
  await rate.fill('1.99');
  await rate.press('Tab');
  await expect(product).toBeFocused();
  await expect(line.getByRole('row')).toHaveCount(3);
  await expect(line.getByRole('row').last()).toContainText('1.99');
  guard.assertClean();
});

test('Rapid Entry never accepts the previous search response during a slow lookup', async ({ page, request }) => {
  const first = await createService(request);
  const second = await createService(request);
  const gate = Promise.withResolvers<void>();

  await page.goto('/pos');
  await page.getByRole('button', { name: 'Rapid Entry' }).click();

  const product = page.locator('#pos-rapid-product');
  const qty = page.getByRole('region', { name: 'Rapid Entry' }).getByLabel('Qty');

  await product.fill(first);
  await expect(page.getByRole('option').first()).toContainText(first);
  await page.route(url => url.pathname === '/api/masters/search' && url.searchParams.get('q') === second, async route => {
    await gate.promise;
    await route.continue();
  });

  const pending = page.waitForRequest(req => req.url().includes('q=' + second));

  await product.fill(second);
  await pending;
  await product.press('Enter');
  await expect(qty).toBeDisabled();
  await expect(product).toBeFocused();
  gate.resolve();
  await expect(page.getByRole('option').first()).toContainText(second);
  await product.press('Enter');
  await expect(qty).toBeFocused();
  await qty.dispatchEvent('keydown', { key: 'Tab', isComposing: true });
  await expect(qty).toBeFocused();
  await qty.press('Escape');
  await expect(product).toBeFocused();
  await expect(page.getByRole('button', { name: 'Catalog', exact: true })).toBeEnabled();
});
