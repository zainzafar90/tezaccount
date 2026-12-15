import { expect, test, type Locator, type Page } from '@playwright/test';
import { attachBrowserErrorGuards } from './e2e-helpers.js';

async function pickFirstOption(page: Page, combobox: Locator) {
  await combobox.focus();
  await expect(combobox).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('option').first()).toBeVisible();
  await combobox.press('ArrowDown');
  await combobox.press('Enter');
}

async function expectSearchReady(combobox: Locator) {
  await expect(combobox).toBeFocused();
  await expect(combobox).toHaveAttribute('aria-expanded', 'true');
}

async function stubPost(page: Page, path: string) {
  await page.route(url => url.pathname === path, async route => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
    } else {
      await route.fulfill({ status: 409, json: { error: 'Stubbed by the line entry spec' } });
    }
  });
}

function nextPost(page: Page, path: string) {
  return page.waitForRequest(req => new URL(req.url()).pathname === path && req.method() === 'POST');
}

async function pressSynthetic(field: Locator, init: { key: string; isComposing?: boolean; keyCode?: number }) {
  await field.evaluate((el, opts) => {
    el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...opts }));
  }, init);
}

test('Sales Invoice: Enter picks into Qty, Tab on the last cell adds a line, Ctrl/Cmd+Enter still posts', async ({ page }) => {
  const guard = attachBrowserErrorGuards(page);
  const products = page.getByRole('combobox', { name: /^Product line \d+$/ });

  await page.goto('/sales/invoices/new');
  await pickFirstOption(page, page.getByRole('combobox', { name: 'Customer', exact: true }));
  await pickFirstOption(page, products.nth(0));
  await expect(page.getByLabel('Qty line 1')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Rate line 1')).toBeFocused();
  await pressSynthetic(page.getByLabel('Rate line 1'), { key: 'Tab', isComposing: true });
  await pressSynthetic(page.getByLabel('Rate line 1'), { key: 'Tab', keyCode: 229 });
  await expect(products).toHaveCount(1);
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByLabel('Qty line 1')).toBeFocused();
  await expect(products).toHaveCount(1);
  await page.getByLabel('Rate line 1').focus();
  await page.keyboard.press('Tab');
  await expect(products).toHaveCount(2);
  await expectSearchReady(products.nth(1));

  await page.getByLabel('Rate line 2').focus();
  await page.keyboard.press('Tab');
  await expect(products).toHaveCount(2);
  await expect(page.getByLabel('Rate line 2')).not.toBeFocused();
  await page.getByLabel('Rate line 1').focus();
  await page.keyboard.press('Tab');
  await expect(products).toHaveCount(2);

  await pickFirstOption(page, products.nth(1));
  await expect(page.getByLabel('Qty line 2')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Post Invoice', exact: true })).toBeEnabled();
  await stubPost(page, '/api/sales/invoices');
  const posted = nextPost(page, '/api/sales/invoices');

  await page.getByLabel('Rate line 2').press('ControlOrMeta+Enter');
  expect((await posted).postDataJSON().lines).toHaveLength(2);
  await expect(products).toHaveCount(2);
  guard.assertClean({ allowHttpStatuses: [409] });
});

test('Quotation: the Tax cell is the last cell and only a complete last line grows the table', async ({ page }) => {
  const guard = attachBrowserErrorGuards(page);
  const products = page.getByRole('combobox', { name: /^Product line \d+$/ });

  await page.goto('/sales/quotations/edit');
  await pickFirstOption(page, products.nth(0));
  await expect(page.getByLabel('Qty line 1')).toBeFocused();

  for (const next of ['Rate line 1', 'Discount line 1', 'Tax line 1']) {
    await page.keyboard.press('Tab');
    await expect(page.getByLabel(next)).toBeFocused();
  }

  await page.keyboard.press('Tab');
  await expectSearchReady(products.nth(1));
  await page.getByLabel('Tax line 2').focus();
  await page.keyboard.press('Tab');
  await expect(products).toHaveCount(2);
  await pickFirstOption(page, products.nth(1));
  await page.getByLabel('Tax line 2').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByLabel('Discount line 2')).toBeFocused();
  await expect(products).toHaveCount(2);
  guard.assertClean();
});

test('Purchase Order drawer: Tab from Unit cost adds a line and Ctrl/Cmd+Enter still creates the PO', async ({ page }) => {
  const guard = attachBrowserErrorGuards(page);

  await page.goto('/purchases/orders');
  await page.getByRole('button', { name: 'New Purchase Order', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const products = dialog.getByRole('combobox', { name: /^PO Product \d+$/ });

  await pickFirstOption(page, dialog.getByRole('combobox', { name: 'Supplier', exact: true }));
  await pickFirstOption(page, products.nth(0));
  await expect(dialog.getByLabel('PO qty 1')).toBeFocused();
  await dialog.getByLabel('PO unit cost 1').fill('125.50');
  await dialog.getByLabel('PO unit cost 1').press('Shift+Tab');
  await expect(products).toHaveCount(1);
  await dialog.getByLabel('PO unit cost 1').press('Tab');
  await expect(products).toHaveCount(2);
  await expectSearchReady(products.nth(1));
  await dialog.getByLabel('PO unit cost 2').press('Tab');
  await expect(products).toHaveCount(2);
  await stubPost(page, '/api/purchases/orders');
  const posted = nextPost(page, '/api/purchases/orders');

  await dialog.getByLabel('PO qty 1').press('ControlOrMeta+Enter');
  expect((await posted).postDataJSON().lines).toEqual([expect.objectContaining({ unitCostMajor: '125.50' })]);
  guard.assertClean({ allowHttpStatuses: [409] });
});

test('Supplier Bill: product and expense lines grow from their last cell and Ctrl/Cmd+Enter still posts', async ({ page }) => {
  const guard = attachBrowserErrorGuards(page);
  const products = page.getByRole('combobox', { name: 'Product', exact: true });
  const serials = page.getByLabel('Serial number (one unit)');

  await page.goto('/purchases/bills/new');
  await pickFirstOption(page, page.getByRole('combobox', { name: 'Supplier', exact: true }));
  await pickFirstOption(page, products.nth(0));
  await expect(page.getByRole('spinbutton', { name: 'Qty', exact: true }).first()).toBeFocused();
  await page.getByLabel('Unit cost', { exact: true }).first().fill('40');
  await serials.first().press('Shift+Tab');
  await expect(products).toHaveCount(1);
  await serials.first().press('Tab');
  await expect(products).toHaveCount(2);
  await expectSearchReady(products.nth(1));
  await serials.nth(1).press('Tab');
  await expect(products).toHaveCount(2);

  await page.getByRole('button', { name: 'More options' }).click();
  await page.getByRole('button', { name: 'Add Expense Line' }).click();
  const expenses = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Account', exact: true }) });
  const accounts = expenses.getByRole('combobox', { name: 'Expense account' });
  const hasTax = (await expenses.getByRole('columnheader', { name: 'Tax %' }).count()) > 0;

  await pickFirstOption(page, accounts.nth(0));
  await expect(expenses.getByLabel('Description').first()).toBeFocused();
  await page.keyboard.type('Freight');
  await expenses.getByLabel('Amount').first().fill('250');
  await (hasTax ? expenses.getByLabel('Tax %').first() : expenses.getByLabel('Amount').first()).press('Tab');
  await expect(accounts).toHaveCount(2);
  await expectSearchReady(accounts.nth(1));
  await stubPost(page, '/api/purchases/bills');
  const posted = nextPost(page, '/api/purchases/bills');

  await expenses.getByLabel('Amount').first().press('ControlOrMeta+Enter');
  const body = (await posted).postDataJSON();

  expect(body.lines).toEqual([expect.objectContaining({ unitCostMajor: '40' })]);
  expect(body.expenseLines).toEqual([expect.objectContaining({ description: 'Freight', amountMajor: '250' })]);
  guard.assertClean({ allowHttpStatuses: [409] });
});

test.describe('line editors on a 390px phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark' });

  async function expectScrollsInsideCard(page: Page, scope: Page | Locator, checkPage: boolean) {
    const table = scope.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Product', exact: true }) }).first();

    await table.scrollIntoViewIfNeeded();
    const layout = await table.evaluate(el => {
      let scroller = el.parentElement;

      while (scroller && !['auto', 'scroll'].includes(getComputedStyle(scroller).overflowX)) {
        scroller = scroller.parentElement;
      }

      return {
        pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
        scrollerInView: (scroller?.getBoundingClientRect().right ?? Infinity) <= window.innerWidth,
        scrollsInside: Boolean(scroller && scroller.scrollWidth > scroller.clientWidth),
        wrapped: Array.from(el.querySelectorAll('th')).filter(th => th.textContent && th.getBoundingClientRect().height > 41).map(th => th.textContent),
      };
    });

    expect({ pageOverflow: !checkPage || layout.pageOverflow <= 0, scrollerInView: layout.scrollerInView, scrollsInside: layout.scrollsInside, wrapped: layout.wrapped })
      .toEqual({ pageOverflow: true, scrollerInView: true, scrollsInside: true, wrapped: [] });
  }

  for (const path of ['/sales/invoices/new', '/sales/quotations/edit', '/purchases/bills/new']) {
    test(`${path} keeps single-line headers and scrolls inside the card`, async ({ page }) => {
      const guard = attachBrowserErrorGuards(page);

      await page.goto(path);
      await expectScrollsInsideCard(page, page, true);
      guard.assertClean();
    });
  }

  test('the Purchase Order drawer keeps single-line headers and scrolls inside the card', async ({ page }) => {
    const guard = attachBrowserErrorGuards(page);

    await page.goto('/purchases/orders');
    await page.getByRole('button', { name: 'New Purchase Order', exact: true }).first().tap();
    await expectScrollsInsideCard(page, page.getByRole('dialog'), false);
    guard.assertClean();
  });
});
