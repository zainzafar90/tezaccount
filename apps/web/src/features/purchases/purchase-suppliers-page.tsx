import { useReviewMode } from '../../app/review-mode';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { NavActionValue, NavigateFn } from '../../app/nav-items';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { PartyFilters, useDirectoryFilters, useDirectoryPagePending } from '../masters/directory-filters';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { PartyMasterDrawer, type PartyEditorTarget } from '../masters/party-master-drawer';
import { useMasterCardPrint } from '../masters/use-master-card-print';
import { useSupplierDirectory } from '../masters/party-directory.api';
import { PurchaseSuppliersTable } from './purchase-suppliers-table';
import { usePurchasesOverview } from './purchases.queries';
import { SupplierPaymentDrawer } from './supplier-payment-drawer';
import { SupplierStatementModal } from './supplier-statement-modal';

export interface PurchaseSuppliersPageProps {
  onNavigate: NavigateFn;
  initialSupplierId?: string;
  initialAction?: NavActionValue;
  actionSeq?: number;
  onConsumeAction?: () => void;
}

export function PurchaseSuppliersPage({
  onNavigate,
  initialSupplierId,
  initialAction,
  actionSeq,
  onConsumeAction,
}: PurchaseSuppliersPageProps) {
  const { currencyPrefix } = useLocale();
  const review = useReviewMode();
  const { t } = useTranslation(['purchases', 'common']);
  const filters = useDirectoryFilters('party');
  const cards = useMasterCardPrint();
  const { list, sort } = filters;
  const [statementId, setStatementId] = useState<string | null>(initialSupplierId ?? null);
  const [paySupplierId, setPaySupplierId] = useState<string | null>(null);
  const [editor, setEditor] = useState<PartyEditorTarget | null>(null);
  const directory = useSupplierDirectory(filters.params);
  const purchQuery = usePurchasesOverview({ limit: 200, slim: true, supplierId: paySupplierId ?? undefined }, Boolean(paySupplierId));
  const pending = useDirectoryPagePending(list, directory.data?.totalSuppliers, directory.isPlaceholderData);

  useEffect(() => {
    if (initialSupplierId) {
      setStatementId(initialSupplierId);
    }
  }, [initialSupplierId, actionSeq]);

  useEffect(() => {
    if (initialAction === 'new') {
      setEditor({ mode: 'create' });
      onConsumeAction?.();
    }
  }, [initialAction, actionSeq, onConsumeAction]);

  if (directory.isError && !directory.data) {
    return (
      <QueryErrorState
        title={t('suppliers.loadFailed')}
        error={directory.error}
        onRetry={() => void directory.refetch()}
      />
    );
  }

  if (directory.isPending && !directory.data) {
    return <PageSkeleton variant="table" label={t('suppliers.loading')} />;
  }

  const { suppliers, totalSuppliers, totalPayables, showBalance } = directory.data;

  return (
    <div className="space-y-4">
      <Container>
        <ContainerHeader
          level="h1"
          title={t('suppliers.title')}
          subtitle={showBalance
            ? t('suppliers.subtitle', { count: totalSuppliers, amount: formatDisplayCurrency(totalPayables, currencyPrefix) })
            : totalSuppliers.toLocaleString()}
          actions={!review && (
            <>
              <Button size="sm" variant="outline" onClick={() => onNavigate('new-supplier-bill')}>
                {t('actions.newBillVi')}
              </Button>
              <Button size="sm" variant="primary" onClick={() => setEditor({ mode: 'create' })}>
                <Plus className="size-3.5" /> {t('actions.newSupplier')}
              </Button>
            </>
          )}
        />
        <ContainerSection>
          <PartyFilters filters={filters} placeholder={t('suppliers.searchPlaceholder')} balance={showBalance} />
        </ContainerSection>
        <PurchaseSuppliersTable
          suppliers={suppliers}
          showBalance={showBalance}
          sort={sort}
          pending={pending}
          review={review}
          cardAction={(id, code) => cards.action('suppliers', id, code)}
          onEdit={(id) => setEditor({ mode: 'edit', id })}
          onStatement={setStatementId}
          onPay={setPaySupplierId}
        />
        <PaginationBar flush page={list.page} pageSize={list.pageSize} total={totalSuppliers} onPageChange={list.setPage} />
      </Container>
      {cards.preview}

      <SupplierStatementModal supplierId={statementId} onClose={() => setStatementId(null)} />
      {paySupplierId && purchQuery.isError && <QueryErrorState title={t('suppliers.loadFailed')} error={purchQuery.error} onRetry={() => void purchQuery.refetch()} />}
      {paySupplierId && !purchQuery.isPlaceholderData && purchQuery.data && (
        <SupplierPaymentDrawer key={`pay-${paySupplierId}`} isOpen data={purchQuery.data} initialSupplierId={paySupplierId} onClose={() => setPaySupplierId(null)} />
      )}
      {!review && editor && <PartyMasterDrawer entity="suppliers" target={editor} onClose={() => setEditor(null)} />}
    </div>
  );
}
