import { useReviewMode } from '../../app/review-mode';
import { useEffect, useState } from 'react';
import { Banknote, FileText, Pencil, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { NavActionValue, NavigateFn } from '../../app/nav-items';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Money } from '../../components/ui/money';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { SortableHeader } from '../../components/ui/sortable-header';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import { PartyContact, PartyFilters, useDirectoryFilters, useDirectoryPagePending } from '../masters/directory-filters';
import { useSupplierDirectory } from '../masters/party-directory.api';
import { PartyMasterDrawer, type PartyEditorTarget } from '../masters/party-master-drawer';
import { useMasterCardPrint } from '../masters/use-master-card-print';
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

        <TableContainer flush>
          <table className="w-full min-w-[820px] table-fixed text-start">
            <colgroup>
              <col style={{ width: '12%' }} />
              <col style={{ width: showBalance ? '30%' : '38%' }} />
              <col style={{ width: showBalance ? '20%' : '26%' }} />
              {showBalance && <col style={{ width: '16%' }} />}
              <col style={{ width: '12%' }} />
              <col style={{ width: 84 }} />
            </colgroup>
            <thead>
              <tr>
                <SortableHeader {...sort} label={t('suppliers.columns.accountNo')} sortKey="code" />
                <SortableHeader {...sort} label={t('common:fields.supplier')} sortKey="name" />
                <SortableHeader {...sort} label={t('common:fields.phone')} sortKey="phone" />
                {showBalance && <SortableHeader {...sort} label={t('suppliers.columns.payableBalance')} sortKey="balance" align="end" />}
                <SortableHeader {...sort} label={t('common:fields.status')} sortKey="status" />
                <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />
              </tr>
            </thead>
          <tbody aria-busy={pending}>
            {pending && <tr><td colSpan={showBalance ? 6 : 5} className="px-4 py-3" role="status">{t('suppliers.loading')}</td></tr>}
            {!pending && suppliers.map((s) => {
              const items: ActionMenuItem[] = [
                { label: t('actions.statement'), icon: <FileText />, onClick: () => setStatementId(s.id) },
                { label: t('common:actions.edit'), icon: <Pencil />, disabled: review, onClick: () => setEditor({ mode: 'edit', id: s.id }) },
                { label: t('actions.pay'), icon: <Banknote />, disabled: review, onClick: () => setPaySupplierId(s.id) },
              ];

              return (
                <tr key={s.id}>
                  <td className="font-mono-num truncate px-3.5 py-2 text-[var(--ui-fg-muted)]">{s.accountNumber}</td>
                  <td className="px-3.5 py-2">
                    <button
                      type="button"
                      onClick={() => setStatementId(s.id)}
                      className="block max-w-full cursor-pointer truncate font-medium text-[var(--ui-fg-base)] hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
                      title={s.businessName}
                    >
                      {s.businessName}
                    </button>
                    <p className="truncate text-xs text-[var(--ui-fg-muted)]">
                      {t('suppliers.terms', { days: s.termDays, warranty: s.defaultSupplierWarrantyDays ?? 0 })}
                    </p>
                  </td>
                  <td className="truncate px-3.5 py-2 text-[var(--ui-fg-subtle)]"><PartyContact party={s} /></td>
                  {showBalance && (
                    <td className="whitespace-nowrap px-3.5 py-2 text-end">
                      <Money amount={s.balanceDue} prefix={currencyPrefix} mode="signed" />
                    </td>
                  )}
                  <td className="whitespace-nowrap px-3.5 py-2"><StatusBadge status={s.status} /></td>
                  <td className="whitespace-nowrap px-3.5 py-2 text-end">
                    <div className="inline-flex items-center justify-end gap-0.5">
                      {cards.button('suppliers', s.id, s.accountNumber)}
                      <ActionMenu variant="icon" ariaLabel={t('common:fields.actions')} items={items} />
                    </div>
                  </td>
                </tr>
              );
            })}
            </tbody>
          </table>
        </TableContainer>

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
