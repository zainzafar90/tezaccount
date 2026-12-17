import { useEffect, useState } from 'react';
import { Banknote, ClipboardList, FilePlus2, RotateCcw } from 'lucide-react';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { NavActionValue, NavigateFn } from '../../app/nav-items';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { VoidDocumentDialog, type VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import { VoucherPdfModal } from '../../components/ui/voucher-pdf-modal';
import { useRegisterColumns } from '../views/register-columns';
import { PurchaseBillsTable } from './purchase-bills-table';
import { PurchaseOrdersTable } from './purchase-orders-table';
import { PurchaseOrderDrawer } from './purchase-order-drawer';
import { PurchasePaymentsTable, type PurchasePdfTarget } from './purchase-payments-table';
import { PurchasesFilterBar, usePurchasesFilters, type PurchasesTab } from './purchases-filter-bar';
import { usePurchasesOverview } from './purchases.api';
import { SupplierCreditDrawer } from './supplier-credit-drawer';
import { SupplierBillViewDrawer } from './supplier-bill-view-drawer';
import type { PurchasesOverviewDto } from './purchases.types';
import { SupplierPaymentDrawer } from './supplier-payment-drawer';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';

export type { PurchasesTab } from './purchases-filter-bar';

export interface PurchasesPageProps {
  onNavigate: NavigateFn;
  initialTab?: PurchasesTab;
  initialAction?: NavActionValue;
  initialSupplierId?: string;
  actionSeq?: number;
  onConsumeAction?: () => void;
}

const TAB_TITLES: Record<PurchasesTab, ParseKeys<'purchases'>> = { orders: 'page.titles.orders', bills: 'page.titles.bills', payments: 'page.titles.payments' };
const PRIMARY_INDEX: Record<PurchasesTab, number> = { orders: 0, bills: 1, payments: 3 };

function HeaderSummary({ tab, currencyPrefix, hideCost, summary }: { tab: PurchasesTab; currencyPrefix: string; hideCost: boolean; summary: PurchasesOverviewDto['summary'] }) {
  const { t } = useTranslation('purchases');
  const amount = tab === 'payments' ? summary.totalPaid : summary.totalPayables;

  if (tab === 'orders') {
    return <>{t('page.openOrders', { count: summary.openOrders })}</>;
  }

  return (
    <>
      {tab === 'payments' ? t('payments.columns.totalSettled') : t('page.payable')}{' '}
      <span className="font-mono-num font-medium text-rose-600 dark:text-rose-400">
        {hideCost ? t('page.hidden') : formatDisplayCurrency(amount, currencyPrefix)}
      </span>
      {tab === 'bills' && <> · {t('page.unpaidBills', { count: summary.openBills })}</>}
    </>
  );
}

export function PurchasesPage({
  onNavigate, initialTab: tab = 'bills', initialAction, initialSupplierId, actionSeq, onConsumeAction,
}: PurchasesPageProps) {
  const [isPayOpen, setIsPayOpen] = useState(false);
  const [isPoOpen, setIsPoOpen] = useState(false);
  const [isVcOpen, setIsVcOpen] = useState(false);
  const [paySupplierId, setPaySupplierId] = useState<string | undefined>(initialSupplierId);
  const [viewBillId, setViewBillId] = useState<string | null>(null);
  const [pdfTarget, setPdfTarget] = useState<PurchasePdfTarget | null>(null);
  const [voidTarget, setVoidTarget] = useState<VoidDocumentTarget | null>(null);
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation(['purchases', 'common']);
  const { data: session } = useSessionQuery();
  const filters = usePurchasesFilters(tab, onNavigate);
  const { list, sortBy, sortDir, handleSort } = filters;
  const purchasesQuery = usePurchasesOverview(filters.params);
  const drawerPurchQuery = usePurchasesOverview(undefined, isPoOpen || isVcOpen || isPayOpen);
  const hideCost = !filters.canFilterCost || Boolean(purchasesQuery.data?.hideCostAndMargin);
  const columns = useRegisterColumns(tab === 'payments' ? 'purchase-payments' : 'supplier-bills', { sortBy, sortDir, onSort: handleSort, hideCost });

  useEffect(() => {
    if (initialAction === 'pay') {
      setPaySupplierId(initialSupplierId);
      setIsPayOpen(true);
      onConsumeAction?.();
    } else if (initialAction === 'new') {
      onConsumeAction?.();
      onNavigate('new-supplier-bill');
    } else if (initialAction === 'credit') {
      setIsVcOpen(true);
      onConsumeAction?.();
    }
  }, [initialAction, initialSupplierId, actionSeq, onConsumeAction, onNavigate]);

  if (purchasesQuery.isPending && !purchasesQuery.data) {
    return <PageSkeleton variant="table" label={t('page.loading')} />;
  }

  if (purchasesQuery.isError || !purchasesQuery.data) {
    return (
      <QueryErrorState title={t('page.loadFailed')} error={purchasesQuery.error} onRetry={() => void purchasesQuery.refetch()} />
    );
  }

  const data = purchasesQuery.data;
  const can = (resource: string, action: string) => !hideCost && hasSessionPermission(session, resource, action);
  const canAddBill = can('supplier_bills', 'add');
  const supById = new Map(data.suppliers.map((s) => [s.id, s]));
  const totalByTab = {
    orders: data.totalOrders ?? data.purchaseOrders.length,
    bills: data.totalBills ?? data.bills.length,
    payments: data.totalPayments ?? data.payments.length,
  };
  const drawerData = drawerPurchQuery.data;
  const pdf = hideCost && pdfTarget?.documentType !== 'GRNVI' ? null : pdfTarget;
  const addActions: Array<ActionMenuItem | false> = [
    can('purchase_orders', 'add') && { label: t('actions.newPurchaseOrder'), icon: <ClipboardList />, onClick: () => setIsPoOpen(true) },
    canAddBill && { label: t('actions.newSupplierBill'), icon: <FilePlus2 />, onClick: () => onNavigate('new-supplier-bill') },
    can('supplier_credits', 'add') && { label: t('actions.purchaseReturn'), icon: <RotateCcw />, onClick: () => setIsVcOpen(true) },
    can('supplier_payments', 'add') && { label: t('actions.paySupplier'), icon: <Banknote />, onClick: openPaymentDrawer },
  ];
  const primary = addActions[PRIMARY_INDEX[tab]];
  const menu = addActions.filter((item): item is ActionMenuItem => Boolean(item));
  const pdfProps = { supById, currencyPrefix, today: data.today, hideCost, onOpenPdf: setPdfTarget, onOpenVoid: setVoidTarget };

  function openPaymentDrawer() {
    setPaySupplierId(undefined);
    setIsPayOpen(true);
  }

  return (
    <div className="space-y-4">
      <Container>
        <ContainerHeader
          level="h1" title={t(TAB_TITLES[tab])}
          subtitle={<HeaderSummary tab={tab} currencyPrefix={currencyPrefix} hideCost={hideCost} summary={data.summary} />}
          actions={menu.length > 0 && (
            <>
              <ActionMenu label={t('page.more')} items={menu} />
              {primary && <Button size="sm" variant="primary" onClick={primary.onClick}><FilePlus2 className="size-3.5" /> {primary.label}</Button>}
            </>
          )}
        />
        <ContainerSection>
          <PurchasesFilterBar
            tab={tab} filters={filters} totals={totalByTab} suppliers={data.suppliers} bankAccounts={data.bankAccounts}
            trailing={tab !== 'orders' && columns.editor}
          />
        </ContainerSection>
        {tab === 'bills' && <PurchaseBillsTable bills={data.bills} columns={columns} canVoid={can('supplier_bills', 'void')} onViewBill={setViewBillId} {...pdfProps} />}
        {tab === 'orders' && (
          <PurchaseOrdersTable
            orders={data.purchaseOrders} currencyPrefix={currencyPrefix} hideCost={hideCost}
            sortBy={sortBy} sortDir={sortDir} onSort={handleSort}
            onConvertToBill={canAddBill ? (po) => onNavigate('new-supplier-bill', { poId: po.id }) : undefined}
          />
        )}
        {tab === 'payments' && <PurchasePaymentsTable payments={data.payments} columns={columns} canVoid={can('supplier_payments', 'void')} {...pdfProps} />}
        <PaginationBar flush page={list.page} pageSize={list.pageSize} total={totalByTab[tab]} onPageChange={list.setPage} />
      </Container>

      {isPoOpen && drawerData && <PurchaseOrderDrawer key="po-drawer" isOpen data={drawerData} onClose={() => setIsPoOpen(false)} />}
      {isVcOpen && drawerData && <SupplierCreditDrawer key="vc-drawer" isOpen data={drawerData} onClose={() => setIsVcOpen(false)} />}
      {isPayOpen && drawerData && (
        <SupplierPaymentDrawer
          key={`pay-${paySupplierId ?? 'default'}-${actionSeq ?? 0}`} isOpen data={drawerData}
          initialSupplierId={paySupplierId} onClose={() => setIsPayOpen(false)}
        />
      )}
      <SupplierBillViewDrawer
        billId={hideCost ? null : viewBillId}
        currencyPrefix={currencyPrefix}
        canPay={can('supplier_payments', 'add')}
        onClose={() => setViewBillId(null)}
        onOpenPdf={setPdfTarget}
        onPaySupplier={(supplierId) => {
          setPaySupplierId(supplierId);
          setIsPayOpen(true);
        }}
      />
      <VoucherPdfModal
        isOpen={Boolean(pdf)} title={pdf?.title ?? t('page.documentPdf')} basePdfUrl={pdf?.url ?? null}
        filename={pdf?.filename ?? 'purchase-document'} documentType={pdf?.documentType} supportsThermal={pdf?.supportsThermal ?? true}
        sharePhone={pdf?.sharePhone} shareSummary={pdf?.summary} onClose={() => setPdfTarget(null)}
      />
      <VoidDocumentDialog key={voidTarget?.endpoint ?? 'void-purch'} target={voidTarget} onClose={() => setVoidTarget(null)} />
    </div>
  );
}
