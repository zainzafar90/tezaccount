import { lazy, type LazyExoticComponent } from 'react';
import { ensureNamespaces, type AppNamespace } from '../i18n';
import { ensureSectionNamespaces, namespacesForSection } from '../i18n/section-namespaces';
import type { AppSection } from './nav-items';
import { isSlowOrMeteredConnection } from './network-hint';

const RELOAD_GUARD_KEY = 'tez_chunk_reload_at';

function isChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');

  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('ChunkLoadError')
  );
}

type LazyComponent = Parameters<typeof lazy>[0] extends () => Promise<{ default: infer C }> ? C : never;

function lazyWithRetry<T extends LazyComponent>(loader: () => Promise<{ default: T }>) {
  return lazy<T>(async () => {
    try {
      return await loader();
    } catch (firstErr) {
      await new Promise((resolve) => globalThis.setTimeout(resolve, 150));

      try {
        return await loader();
      } catch (secondErr) {
        if (typeof window !== 'undefined' && isChunkLoadError(secondErr ?? firstErr)) {
          const lastReload = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) ?? '0');

          if (Date.now() - lastReload > 15_000) {
            window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
            window.location.reload();
          }
        }

        throw secondErr;
      }
    }
  });
}

type PageModules = Record<string, () => Promise<Record<string, unknown>>>;
type LazyPageMap<L extends PageModules> = {
  [K in keyof L]: Awaited<ReturnType<L[K]>> extends Record<K, infer C extends LazyComponent> ? LazyExoticComponent<C> : never;
};

function lazyPages<L extends PageModules>(
  loaders: L,
  namespacesByLoader: Map<() => Promise<unknown>, readonly AppNamespace[]>
): LazyPageMap<L> {
  const entries = Object.entries(loaders).map(([key, load]) => {
    const ns = namespacesByLoader.get(load) ?? [];

    return [
      key,
      lazyWithRetry(async () => {
        const [mod] = await Promise.all([load(), ns.length > 0 ? ensureNamespaces(ns) : Promise.resolve()]);

        return { default: mod[key] as LazyComponent };
      }),
    ];
  });

  return Object.fromEntries(entries) as LazyPageMap<L>;
}

const PAGE_LOADERS = {
  TradeRegisterPage: () => import('../features/registers/trade-register-page'),
  DashboardPage: () => import('../features/dashboard/dashboard-page'),
  KhataPage: () => import('../features/khata/khata-page'),
  SalesInvoicesPage: () => import('../features/sales/sales-invoices-page'),
  SalesReceiptsPage: () => import('../features/sales/sales-receipts-page'),
  SalesCustomersPage: () => import('../features/sales/sales-customers-page'),
  NewSalesInvoicePage: () => import('../features/sales/new-sales-invoice-page'),
  RecordReceiptPage: () => import('../features/sales/record-receipt-page'),
  SalesPipelinePage: () => import('../features/sales/sales-pipeline-page'),
  QuotationsPage: () => import('../features/quotations/quotations-page'),
  QuotationWorkbenchPage: () => import('../features/quotations/quotation-workbench-page'),
  PosPage: () => import('../features/pos/pos-page'),
  PurchasesPage: () => import('../features/purchases/purchases-page'),
  PurchaseSuppliersPage: () => import('../features/purchases/purchase-suppliers-page'),
  NewSupplierBillPage: () => import('../features/purchases/new-supplier-bill-page'),
  BankingPage: () => import('../features/banking/banking-page'),
  MastersPage: () => import('../features/masters/masters-page'),
  PriceListsPage: () => import('../features/inventory/price-lists-page'),
  AccountingPage: () => import('../features/accounting/accounting-page'),
  ShelfWarrantyPage: () => import('../features/shelf-warranty/shelf-warranty-page'),
  WarehousesPage: () => import('../features/inventory/warehouses-page'),
  ManufacturingPage: () => import('../features/manufacturing/manufacturing-page'),
  FixedAssetsPage: () => import('../features/fixed-assets/fixed-assets-page'),
  ProjectsBudgetsPage: () => import('../features/projects-budgets/projects-budgets-page'),
  WorkforceRecurringPage: () => import('../features/workforce-recurring/workforce-recurring-page'),
  TaxPage: () => import('../features/tax/tax-page'),
  FxPage: () => import('../features/fx/fx-page'),
  GovernancePage: () => import('../features/governance/governance-page'),
  ReportsPage: () => import('../features/reports/reports-page'),
  SettingsHubPage: () => import('../features/settings/settings-hub-page'),
};

const L = PAGE_LOADERS;
const SECTION_PREFETCH_MAP: Record<AppSection, () => Promise<unknown>> = {
  dashboard: L.DashboardPage, khata: L.KhataPage,
  'sales-quotations': L.QuotationsPage, 'sales-quotation-workbench': L.QuotationWorkbenchPage,
  'sales-orders': L.SalesPipelinePage,
  'sales-invoices': L.SalesInvoicesPage, 'sales-returns': L.SalesInvoicesPage,
  'sales-all': L.TradeRegisterPage, 'purchases-all': L.TradeRegisterPage,
  'sales-receipts': L.SalesReceiptsPage, 'record-receipt': L.RecordReceiptPage,
  'sales-customers': L.SalesCustomersPage, 'new-invoice': L.NewSalesInvoicePage,
  pos: L.PosPage,
  'purchase-orders': L.PurchasesPage, purchases: L.PurchasesPage, 'purchase-payments': L.PurchasesPage,
  'purchase-suppliers': L.PurchaseSuppliersPage, 'new-supplier-bill': L.NewSupplierBillPage,
  banking: L.BankingPage, 'banking-payments': L.BankingPage, 'banking-receipts': L.BankingPage,
  'banking-transfers': L.BankingPage, 'banking-contra': L.BankingPage,
  'banking-reconcile': L.BankingPage, 'banking-cheques': L.BankingPage,
  'inventory-products': L.MastersPage,
  'inventory-adjustments': L.WarehousesPage, 'inventory-barcodes': L.WarehousesPage, warehouses: L.WarehousesPage,
  'price-lists': L.PriceListsPage, warranty: L.ShelfWarrantyPage, manufacturing: L.ManufacturingPage,
  'fixed-assets': L.FixedAssetsPage, 'projects-budgets': L.ProjectsBudgetsPage,
  'workforce-employees': L.WorkforceRecurringPage, 'workforce-targets': L.WorkforceRecurringPage,
  'workforce-recurring': L.WorkforceRecurringPage,
  accounting: L.AccountingPage, 'accounting-coa': L.AccountingPage,
  tax: L.TaxPage, fx: L.FxPage, governance: L.GovernancePage,
  reports: L.ReportsPage, settings: L.SettingsHubPage,
};

const LOADER_NAMESPACES = new Map<() => Promise<unknown>, readonly AppNamespace[]>();

for (const [section, loader] of Object.entries(SECTION_PREFETCH_MAP) as Array<[AppSection, () => Promise<unknown>]>) {
  const merged = new Set<AppNamespace>([...(LOADER_NAMESPACES.get(loader) ?? []), ...namespacesForSection(section)]);

  LOADER_NAMESPACES.set(loader, [...merged]);
}

export const LazyPages = lazyPages(PAGE_LOADERS, LOADER_NAMESPACES);

const CORE_SECTIONS: AppSection[] = [
  'dashboard', 'khata', 'sales-invoices', 'sales-receipts', 'sales-customers',
  'purchases', 'banking', 'accounting', 'reports', 'settings',
];
const prefetched = new Set<() => Promise<unknown>>();

export function prefetchSection(section: AppSection): void {
  const loader = SECTION_PREFETCH_MAP[section];

  void ensureSectionNamespaces(section).catch(() => undefined);

  if (prefetched.has(loader)) {
    return;
  }

  prefetched.add(loader);
  void loader().catch(() => {
    prefetched.delete(loader);
  });
}

export function prefetchCoreSections(): () => void {
  if (isSlowOrMeteredConnection()) {
    return () => {};
  }

  const timers = CORE_SECTIONS.map((section, idx) =>
    globalThis.setTimeout(() => {
      if (!isSlowOrMeteredConnection()) {
        prefetchSection(section);
      }
    }, idx * 140)
  );

  return () => timers.forEach((id) => globalThis.clearTimeout(id));
}

export function scheduleCorePrefetch(): () => void {
  let cancelPrefetch: (() => void) | null = null;
  const delayTimer = globalThis.setTimeout(() => {
    if ('requestIdleCallback' in window) {
      const idleId = window.requestIdleCallback(() => {
        cancelPrefetch = prefetchCoreSections();
      });

      cancelPrefetch = () => window.cancelIdleCallback(idleId);
    } else {
      cancelPrefetch = prefetchCoreSections();
    }
  }, 2000);

  return () => {
    globalThis.clearTimeout(delayTimer);
    cancelPrefetch?.();
  };
}
