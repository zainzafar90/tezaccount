import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { AppSection } from '../apps/web/src/app/app-section.js';
import { SECTION_PATHS } from '../apps/web/src/app/section-paths.js';
import { SETTINGS_NAV_GROUPS, type SettingsTabId } from '../apps/web/src/app/settings-nav.js';
import { smartModulesSchema } from '../packages/shared/src/price-lists-settings-schemas.js';
import { attachApiActivityGuard, attachBrowserErrorGuards, withAllSmartModules } from './e2e-helpers.js';

type ReadinessCheck = (content: Locator, page: Page) => Promise<void>;

const MODULE_KEYS = Object.keys(smartModulesSchema.shape);
const SETTINGS_TABS = SETTINGS_NAV_GROUPS.flatMap((g) => g.links).filter((i) => i.section === 'settings').map((i) => i.id as SettingsTabId);

const hasText = (re: RegExp): ReadinessCheck => (c) => expect(c).toContainText(re, { timeout: 15_000 });
const hasHeadingAndBtn = (heading: RegExp, btn: RegExp): ReadinessCheck => async (c) => {
  await expect(c.getByRole('heading', { name: heading }).first()).toBeVisible({ timeout: 15_000 });
  await expect(c.getByRole('button', { name: btn }).first()).toBeVisible({ timeout: 15_000 });
};

const ROUTE_READY: Record<AppSection, ReadinessCheck> = {
  dashboard: async (c) => {
    await expect(c.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
    await expect(c.getByRole('button', { name: /All widgets|Dashboard view|Today|This Month/i }).first()).toBeVisible({ timeout: 15_000 });
  },
  pos: hasText(/Counter Cart/i),
  khata: hasText(/Customer Ledger/i),
  'sales-invoices': hasHeadingAndBtn(/Sales Invoices & Credit Notes/i, /New Invoice|Record Receipt/i),
  'sales-all': hasText(/All Sales|Sales Register/i),
  'purchases-all': hasText(/All Purchases|Purchase Register/i),
  'new-invoice': hasHeadingAndBtn(/New Sales Invoice/i, /Add Line|Post/i),
  'sales-receipts': hasHeadingAndBtn(/Customer Receipts/i, /Record Receipt/i),
  'record-receipt': async (_c, page) => {
    await expect(page.getByRole('dialog').getByRole('heading', { name: /Receive Payment/i })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('dialog').locator('form input, form button').first()).toBeVisible({ timeout: 15_000 });
  },
  'sales-returns': async (c) => {
    await expect(c.getByRole('heading', { name: /Returns & Claims/i })).toBeVisible({ timeout: 15_000 });
    await expect(c.getByRole('tab', { name: /Credit Notes/i })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  },
  'sales-quotations': hasHeadingAndBtn(/Quotations/i, /New Quotation/i),
  'sales-quotation-workbench': hasHeadingAndBtn(/New Quotation/i, /Save|Create Quotation/i),
  'sales-orders': hasHeadingAndBtn(/Sales Orders/i, /New Order/i),
  'sales-customers': hasHeadingAndBtn(/Customers/i, /New Customer|Add Customer/i),
  purchases: hasHeadingAndBtn(/Supplier Bills/i, /New Bill|New Supplier Bill/i),
  'new-supplier-bill': hasHeadingAndBtn(/New Supplier Bill/i, /Add Line|Post/i),
  'purchase-payments': hasText(/Supplier Payments/i),
  'purchase-orders': hasHeadingAndBtn(/Purchase Orders/i, /New Purchase Order/i),
  'purchase-suppliers': hasHeadingAndBtn(/Supplier Ledger/i, /New Supplier/i),
  'inventory-products': hasHeadingAndBtn(/Products/i, /Add Product|Brands/i),
  'inventory-adjustments': hasHeadingAndBtn(/Stock Adjustments/i, /New Adjustment/i),
  'inventory-barcodes': hasHeadingAndBtn(/Print Barcodes/i, /Print Labels \(PDF\)/i),
  warehouses: hasHeadingAndBtn(/Warehouses/i, /Transfer Stock/i),
  'price-lists': hasText(/Wholesale Price Lists/i),
  warranty: hasText(/Stock Warranty & Supplier Claims/i),
  manufacturing: hasText(/Assembly Production Jobs|Import Letters of Credit/i),
  banking: hasHeadingAndBtn(/Account Balances/i, /New Account/i),
  'banking-payments': hasHeadingAndBtn(/Other Payments/i, /New Payment/i),
  'banking-receipts': hasHeadingAndBtn(/Other Receipts/i, /New Receipt/i),
  'banking-transfers': hasHeadingAndBtn(/Transfers/i, /New Transfer/i),
  'banking-contra': hasHeadingAndBtn(/Contra Payments/i, /New Contra/i),
  'banking-reconcile': async (c) => {
    await expect(c.getByRole('heading', { name: /Bank Reconciliation/i })).toBeVisible({ timeout: 15_000 });
    await expect(c.getByText(/Statement Balance|Statement Date/i).first()).toBeVisible({ timeout: 15_000 });
  },
  'banking-cheques': hasHeadingAndBtn(/Post-Dated Cheques/i, /Add Cheque/i),
  accounting: async (c) => {
    await expect(c.getByRole('tab', { name: /Ledger & Trial Balance/i })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
    await expect(c.getByText(/Books Balanced|Trial Balance/i).first()).toBeVisible({ timeout: 15_000 });
  },
  'accounting-coa': async (c) => {
    await expect(c.getByRole('tab', { name: /Chart of Accounts/i })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
    await expect(c.getByPlaceholder(/Search code or name/i)).toBeVisible({ timeout: 15_000 });
  },
  tax: hasHeadingAndBtn(/Tax Rates & FBR Filing/i, /Add Tax Rate/i),
  fx: hasHeadingAndBtn(/Multi-Currency & FX Revaluation/i, /Set Spot Rate/i),
  'fixed-assets': hasText(/Fixed Assets & Depreciation/i),
  'projects-budgets': hasText(/Projects & Fiscal Budgets/i),
  'workforce-employees': hasHeadingAndBtn(/Employees/i, /Add Employee/i),
  'workforce-targets': hasHeadingAndBtn(/Sales Targets & Commissions/i, /Set Target/i),
  'workforce-recurring': hasHeadingAndBtn(/Recurring Entries/i, /New Schedule/i),
  governance: hasHeadingAndBtn(/Task Center/i, /^Add$/i),
  reports: hasText(/Reports Center/i),
  settings: async (c) => {
    await expect(c.getByText(/Modules & Sidebar Visibility/i)).toBeVisible({ timeout: 15_000 });
    await expect(c.locator('#module-switch-pos')).toBeVisible({ timeout: 15_000 });
  },
};

const SETTINGS_TAB_READY: Record<SettingsTabId, ReadinessCheck> = {
  features: ROUTE_READY.settings,
  business: hasHeadingAndBtn(/Business Divisions/i, /Add Division/i),
  'bank-accounts': hasHeadingAndBtn(/Bank Accounts & Cash Registers/i, /Add Bank \/ Cash Account/i),
  columns: hasText(/All registers|Visible/i),
  'import-plan': hasText(/Active Subscription Plan/i),
  'users-roles': hasHeadingAndBtn(/Team Members/i, /Save Section/i),
  'lock-dates': async (c) => {
    await expect(c.getByRole('heading', { name: /Lock Dates/i })).toBeVisible({ timeout: 15_000 });
    await expect(c.getByRole('searchbox', { name: /Search/i })).toBeVisible({ timeout: 15_000 });
  },
  activity: hasText(/Activity History/i),
};

const MOBILE_DARK_SECTIONS: AppSection[] = [
  'dashboard', 'sales-invoices', 'new-invoice', 'record-receipt', 'inventory-products', 'inventory-adjustments',
  'banking-payments', 'accounting-coa', 'tax', 'workforce-employees', 'workforce-targets', 'governance',
];

const ERROR_TEXT_RE = /this view ran into a rendering issue|something went wrong|application error|could not load|failed to load/i;
const LOADING_TEXT_RE = /\bLoading\b[^.\n]*(?:\.\.\.|…)/i;

test('full-app UAT: every route in SECTION_PATHS and every Settings tab renders its loaded view cleanly', async ({ page, request, baseURL }) => {
  test.setTimeout(180_000);
  const expectedOrigin = new URL(baseURL ?? '').origin;
  const restoreModules = await withAllSmartModules(request);

  try {
    const apiGuard = attachApiActivityGuard(page);
    const guard = attachBrowserErrorGuards(page);

    const routeEntries = Object.entries(SECTION_PATHS) as Array<[AppSection, string]>;
    const targets = [
      ...routeEntries.map(([section, url]) => ({ kind: 'section' as const, key: section, label: `section:${section}`, url, check: ROUTE_READY[section] })),
      ...SETTINGS_TABS.map((tab) => ({ kind: 'tab' as const, key: tab, label: `settings:${tab}`, url: `/settings?settingsTab=${tab}`, check: SETTINGS_TAB_READY[tab] })),
    ];
    const visitedSections = new Set<string>();
    const visitedTabs = new Set<string>();

    for (const target of targets) {
      expect(typeof target.check, `Missing readiness check for ${target.label}`).toBe('function');
      await page.goto(target.url, { waitUntil: 'domcontentloaded' });
      const content = page.locator('[data-page-content]');

      await expect(content, `${target.label} (${target.url}) missing page content`).toBeVisible({ timeout: 15_000 });
      await target.check(content, page);
      await apiGuard.waitForSettled(`${target.label} (${target.url})`);
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
      await expect(content, `${target.label} (${target.url}) stayed in loading state`).not.toContainText(LOADING_TEXT_RE, { timeout: 15_000 });
      await expect(content, `${target.label} (${target.url}) showed error state`).not.toContainText(ERROR_TEXT_RE, { timeout: 15_000 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${target.label} overflow`).toBeLessThanOrEqual(2);

      if (target.kind === 'section') {
        await expect(page).toHaveURL((u) => u.origin === expectedOrigin && u.pathname === SECTION_PATHS[target.key]);
        visitedSections.add(target.key);
      } else {
        await expect(page).toHaveURL((u) => u.origin === expectedOrigin && u.pathname === '/settings' && u.searchParams.get('settingsTab') === target.key);
        visitedTabs.add(target.key);
      }
    }

    const expectedTabs = SETTINGS_NAV_GROUPS.flatMap((g) => g.links).filter((i) => i.section === 'settings').map((i) => i.id);

    expect([...visitedSections].sort()).toEqual(Object.keys(SECTION_PATHS).sort());
    expect([...visitedTabs].sort()).toEqual([...expectedTabs].sort());

    await page.goto('/settings?settingsTab=features', { waitUntil: 'domcontentloaded' });
    await apiGuard.waitForSettled('settings:features');
    const visitedModules = new Set<string>();

    for (const key of MODULE_KEYS) {
      const toggle = page.locator(`#module-switch-${key}`);

      await expect(toggle, `Smart module toggle #module-switch-${key} missing on Features tab`).toBeVisible();
      await expect(toggle).toBeChecked();
      visitedModules.add(key);
    }

    expect([...visitedModules].sort()).toEqual(Object.keys(smartModulesSchema.shape).sort());

    apiGuard.assertNoApiErrors(`HTTP/network API errors across ${targets.length} screens`);
    guard.assertClean();
  } finally {
    await restoreModules();
  }
});

test('full-app UAT: mobile dark mode activates dark theme and renders screens cleanly without overflow', async ({ page, request }) => {
  test.setTimeout(120_000);
  const restoreModules = await withAllSmartModules(request);

  try {
    await page.setViewportSize({ width: 375, height: 820 });
    await page.emulateMedia({ colorScheme: 'dark' });

    const apiGuard = attachApiActivityGuard(page);
    const guard = attachBrowserErrorGuards(page);

    const mobileTargets = [
      ...MOBILE_DARK_SECTIONS.map((s) => ({ url: SECTION_PATHS[s], check: ROUTE_READY[s] })),
      { url: '/settings?settingsTab=business', check: SETTINGS_TAB_READY.business },
    ];

    for (const target of mobileTargets) {
      await page.goto(target.url, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('html')).toHaveClass(/\bdark\b/);

      const content = page.locator('[data-page-content]');

      await target.check(content, page);
      await apiGuard.waitForSettled(`Mobile dark ${target.url}`);
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
      await expect(content, `Mobile dark ${target.url} stayed in loading state`).not.toContainText(LOADING_TEXT_RE, { timeout: 15_000 });
      await expect(content, `Mobile dark ${target.url} showed error state`).not.toContainText(ERROR_TEXT_RE, { timeout: 15_000 });

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

      expect(overflow, `Mobile dark ${target.url} overflowed 375px viewport`).toBeLessThanOrEqual(2);
    }

    apiGuard.assertNoApiErrors('Mobile dark HTTP/network API errors');
    guard.assertClean();
  } finally {
    await restoreModules();
  }
});
