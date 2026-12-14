import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../app/locale-context';
import type { NavActionValue, NavigateFn } from '../../app/nav-items';
import { Container, ContainerSection } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import type { VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import { useRegisterColumns } from '../views/register-columns';
import { PurchaseBillsTable } from './purchase-bills-table';
import { PurchaseOrdersTable } from './purchase-orders-table';
import { PurchasePaymentsTable, type PurchasePdfTarget } from './purchase-payments-table';
import { PurchasesDrawers } from './purchases-drawers';
import { PurchasesFilterBar } from './purchases-filter-bar';
import { PurchasesPageHeader } from './purchases-page-header';
import { usePurchasesOverview } from './purchases.queries';
import { usePurchasesFilters } from './use-purchases-filters';
import type { PurchasesTab } from './use-purchases-filters';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';

export type { PurchasesTab } from './use-purchases-filters';

export interface PurchasesPageProps {
  onNavigate: NavigateFn;
  initialTab?: PurchasesTab;
  initialAction?: NavActionValue;
  initialSupplierId?: string;
  actionSeq?: number;
  onConsumeAction?: () => void;
}

export function PurchasesPage({
  onNavigate,
  initialTab: tab = 'bills',
  initialAction,
  initialSupplierId,
  actionSeq,
  onConsumeAction,
}: PurchasesPageProps) {
  const [isPayOpen, setIsPayOpen] = useState(false);
  const [isPoOpen, setIsPoOpen] = useState(false);
  const [isVcOpen, setIsVcOpen] = useState(false);
  const [paySupplierId, setPaySupplierId] = useState<string | undefined>(initialSupplierId);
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
  const pdfProps = { supById, currencyPrefix, today: data.today, hideCost, onOpenPdf: setPdfTarget, onOpenVoid: setVoidTarget };

  function openPaymentDrawer() {
    setPaySupplierId(undefined);
    setIsPayOpen(true);
  }

  return (
    <div className="space-y-4">
      <Container>
        <PurchasesPageHeader
          tab={tab}
          currencyPrefix={currencyPrefix}
          hideCost={hideCost}
          summary={data.summary}
          canAddPo={can('purchase_orders', 'add')}
          canAddBill={canAddBill}
          canAddCredit={can('supplier_credits', 'add')}
          canAddPayment={can('supplier_payments', 'add')}
          onNewPo={() => setIsPoOpen(true)}
          onNewBill={() => onNavigate('new-supplier-bill')}
          onNewCredit={() => setIsVcOpen(true)}
          onPaySupplier={openPaymentDrawer}
        />
        <ContainerSection>
          <PurchasesFilterBar
            tab={tab} filters={filters} totals={totalByTab} suppliers={data.suppliers} bankAccounts={data.bankAccounts}
            trailing={tab !== 'orders' && columns.editor}
          />
        </ContainerSection>
        {tab === 'bills' && <PurchaseBillsTable bills={data.bills} columns={columns} canVoid={can('supplier_bills', 'void')} {...pdfProps} />}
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

      <PurchasesDrawers
        drawerData={drawerPurchQuery.data} isPoOpen={isPoOpen} isVcOpen={isVcOpen} isPayOpen={isPayOpen}
        paySupplierId={paySupplierId} actionSeq={actionSeq} pdfTarget={hideCost && pdfTarget?.documentType !== 'GRNVI' ? null : pdfTarget} voidTarget={voidTarget}
        onClosePo={() => setIsPoOpen(false)} onCloseVc={() => setIsVcOpen(false)} onClosePay={() => setIsPayOpen(false)}
        onClosePdf={() => setPdfTarget(null)} onCloseVoid={() => setVoidTarget(null)}
      />
    </div>
  );
}
