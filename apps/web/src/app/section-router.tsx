import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { PageSkeleton, type PageSkeletonVariant } from '../components/ui/page-skeleton';
import { PosPageSkeleton } from '../features/pos/pos-page-skeleton';
import type { KhataOverviewResponse } from '../features/khata/khata.types';
import type { AppSection, NavigateFn, NavParams } from './nav-items';
import { ReviewNavigation, useIsolatedDemo, useReviewMode } from './review-mode';
import { LazyPages } from './section-loaders';

const {
  DashboardPage, KhataPage, SalesInvoicesPage, SalesReceiptsPage, SalesCustomersPage,
  NewSalesInvoicePage, RecordReceiptPage, SalesPipelinePage, QuotationsPage, QuotationWorkbenchPage,
  PosPage, PurchasesPage, PurchaseSuppliersPage, NewSupplierBillPage, BankingPage,
  MastersPage, PriceListsPage, AccountingPage, ShelfWarrantyPage, WarehousesPage,
  ManufacturingPage, FixedAssetsPage, ProjectsBudgetsPage, WorkforceRecurringPage,
  TaxPage, FxPage, GovernancePage, ReportsPage, SettingsHubPage, TradeRegisterPage,
} = LazyPages;

const BANKING_SECTION_TAB: Partial<Record<AppSection, string>> = {
  banking: 'accounts',
  'banking-payments': 'payments',
  'banking-receipts': 'receipts',
  'banking-transfers': 'transfers',
  'banking-contra': 'contra',
  'banking-reconcile': 'reconcile',
  'banking-cheques': 'cheques',
};

const PURCHASE_SECTION_TAB: Partial<Record<AppSection, 'orders' | 'bills' | 'payments'>> = {
  'purchase-orders': 'orders',
  purchases: 'bills',
  'purchase-payments': 'payments',
};

const WAREHOUSE_SECTION_TAB: Partial<Record<AppSection, 'warehouses' | 'adjustments' | 'barcodes'>> = {
  warehouses: 'warehouses',
  'inventory-adjustments': 'adjustments',
  'inventory-barcodes': 'barcodes',
};

const WORKFORCE_SECTION_TAB: Partial<Record<AppSection, 'employees' | 'targets' | 'recurring'>> = {
  'workforce-employees': 'employees',
  'workforce-targets': 'targets',
  'workforce-recurring': 'recurring',
};

const SPLIT_SECTIONS = new Set<AppSection>(['khata', 'reports', 'price-lists', 'settings']);
const FORM_SECTIONS = new Set<AppSection>(['new-invoice', 'record-receipt', 'new-supplier-bill', 'sales-quotation-workbench']);

function skeletonVariantFor(section: AppSection): PageSkeletonVariant {
  if (section === 'dashboard') {
    return 'dashboard';
  }

  if (SPLIT_SECTIONS.has(section)) {
    return 'split';
  }

  return FORM_SECTIONS.has(section) ? 'form' : 'table';
}

export interface SectionRouterProps {
  activeSection: AppSection;
  navParams: NavParams;
  navSeq: number;
  khataData?: KhataOverviewResponse;
  khataLoading?: boolean;
  onNavigate: NavigateFn;
  onConsumeAction: () => void;
}

export function SectionRouter({
  activeSection,
  navParams: params,
  navSeq,
  khataData,
  khataLoading,
  onNavigate,
  onConsumeAction,
}: SectionRouterProps) {
  const { t } = useTranslation('nav');
  const demo = useIsolatedDemo();
  const review = useReviewMode();
  const navParams = review ? { ...params, action: undefined } : params;
  const bankingTab = BANKING_SECTION_TAB[activeSection];
  const purchaseTab = PURCHASE_SECTION_TAB[activeSection];
  const warehouseTab = WAREHOUSE_SECTION_TAB[activeSection];
  const workforceTab = WORKFORCE_SECTION_TAB[activeSection];
  const action = { initialAction: navParams.action, actionSeq: navSeq, onConsumeAction };
  const skeleton = (label: string) => (activeSection === 'pos'
    ? <PosPageSkeleton label={label} />
    : <PageSkeleton variant={skeletonVariantFor(activeSection)} label={label} />);

  if (demo && (activeSection === 'governance' || activeSection === 'workforce-recurring')) {
    return <ReviewNavigation onNavigate={onNavigate} demo />;
  }

  if (review && (activeSection === 'pos' || FORM_SECTIONS.has(activeSection))) {
    return <ReviewNavigation onNavigate={onNavigate} />;
  }

  if (khataLoading && !khataData) {
    return skeleton(t('shell.loadingWorkspace'));
  }

  return (
    <Suspense fallback={skeleton(t('shell.loadingView'))}>
      {activeSection === 'dashboard' && <DashboardPage onNavigate={onNavigate} />}
      {activeSection === 'khata' && khataData && <KhataPage data={khataData} {...action} />}
      {activeSection === 'sales-quotations' && (
        <QuotationsPage onNavigate={onNavigate} initialAction={navParams.action} onConsumeAction={onConsumeAction} />
      )}
      {activeSection === 'sales-quotation-workbench' && (
        <QuotationWorkbenchPage
          key={`${navParams.quoteId ?? 'new'}-${navParams.quoteDocType ?? 'SQ'}-${navSeq}`}
          onNavigate={onNavigate}
          quoteId={navParams.quoteId}
          initialDocType={navParams.quoteDocType}
        />
      )}
      {activeSection === 'sales-orders' && <SalesPipelinePage initialTab="orders" onNavigate={onNavigate} {...action} />}
      {activeSection === 'sales-all' && <TradeRegisterPage area="sales" onNavigate={onNavigate} />}
      {activeSection === 'purchases-all' && <TradeRegisterPage area="purchases" onNavigate={onNavigate} />}
      {activeSection === 'sales-invoices' && <SalesInvoicesPage key="invoices" onNavigate={onNavigate} {...action} />}
      {activeSection === 'sales-returns' && (
        <SalesInvoicesPage key="returns" returnsMode onNavigate={onNavigate} {...action} />
      )}
      {activeSection === 'sales-receipts' && <SalesReceiptsPage onNavigate={onNavigate} />}
      {activeSection === 'sales-customers' && (
        <SalesCustomersPage onNavigate={onNavigate} initialCustomerId={navParams.customerId} {...action} />
      )}
      {activeSection === 'new-invoice' && (
        <NewSalesInvoicePage
          key={`${navParams.customerId ?? ''}-${navParams.invoiceId ?? ''}-${navSeq}`}
          onNavigate={onNavigate}
          initialCustomerId={navParams.customerId}
          initialCopyInvoiceId={navParams.invoiceId}
        />
      )}
      {activeSection === 'record-receipt' && (
        <RecordReceiptPage
          key={`${navParams.customerId ?? ''}-${navParams.invoiceId ?? ''}-${navSeq}`}
          onNavigate={onNavigate}
          initialCustomerId={navParams.customerId}
          initialInvoiceId={navParams.invoiceId}
        />
      )}
      {activeSection === 'pos' && khataData && <PosPage data={khataData} />}
      {purchaseTab && (
        <PurchasesPage onNavigate={onNavigate} initialTab={purchaseTab} initialSupplierId={navParams.supplierId} {...action} />
      )}
      {activeSection === 'purchase-suppliers' && (
        <PurchaseSuppliersPage onNavigate={onNavigate} initialSupplierId={navParams.supplierId} {...action} />
      )}
      {activeSection === 'new-supplier-bill' && (
        <NewSupplierBillPage key={`${navParams.poId ?? ''}-${navSeq}`} onNavigate={onNavigate} initialPoId={navParams.poId} />
      )}
      {bankingTab && (
        <BankingPage initialTab={navParams.bankingTab ?? bankingTab} initialBankAccountId={navParams.bankAccountId} {...action} />
      )}
      {activeSection === 'inventory-products' && (
        <MastersPage lockedTab="products" onBarcodeLabels={() => onNavigate('inventory-barcodes')} initialStockFilter={navParams.stockFilter} {...action} />
      )}
      {activeSection === 'price-lists' && <PriceListsPage {...action} />}
      {activeSection === 'warranty' && <ShelfWarrantyPage />}
      {warehouseTab && <WarehousesPage initialTab={warehouseTab} {...action} />}
      {activeSection === 'manufacturing' && <ManufacturingPage />}
      {activeSection === 'fixed-assets' && <FixedAssetsPage />}
      {activeSection === 'projects-budgets' && <ProjectsBudgetsPage />}
      {workforceTab && <WorkforceRecurringPage initialTab={workforceTab} actionSeq={navSeq} />}
      {(activeSection === 'accounting' || activeSection === 'accounting-coa') && khataData && (
        <AccountingPage
          businessUnits={khataData.businessUnits}
          initialView={activeSection === 'accounting-coa' ? 'coa' : 'ledger'}
          {...action}
        />
      )}
      {activeSection === 'tax' && <TaxPage />}
      {activeSection === 'fx' && <FxPage />}
      {activeSection === 'governance' && <GovernancePage onNavigate={onNavigate} />}
      {activeSection === 'reports' && <ReportsPage initialReportId={navParams.reportId} />}
      {activeSection === 'settings' && (
        <SettingsHubPage key={`${navParams.settingsTab ?? 'default'}-${navSeq}`} initialTab={navParams.settingsTab} onNavigate={onNavigate} />
      )}
    </Suspense>
  );
}
