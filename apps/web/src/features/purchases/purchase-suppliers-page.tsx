import { useReviewMode } from '../../app/review-mode';
import { useEffect, useState } from 'react';
import { Banknote, FileText, Pencil, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { NavActionValue, NavigateFn } from '../../app/nav-items';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Money } from '../../components/ui/money';
import { PartyContact, PartyFilters, useDirectoryFilters, useDirectoryPagePending } from '../masters/directory-filters';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { SortableHeader } from '../../components/ui/sortable-header';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { PartyMasterDrawer, type PartyEditorTarget } from '../masters/party-master-drawer';
import type { SearchPartyHit } from '../masters/masters-search.api';
import { isDirectoryLocalSearchEligible, mergeLocalPartyRows, useLocalPartySearch } from '../masters/use-local-party-search';
import { useMasterCardPrint } from '../masters/use-master-card-print';
import { useSupplierDirectory, type SupplierDirectory } from '../masters/party-directory.api';
import { usePrefetchSupplierStatement, usePurchasesOverview } from './purchases.api';
import { SupplierPaymentDrawer } from './supplier-payment-drawer';
import { SupplierStatementModal } from './supplier-statement-modal';

type SupplierRow = SupplierDirectory['suppliers'][number] & { balancePending?: boolean };

function toLocalSupplierRow(hit: SearchPartyHit): SupplierDirectory['suppliers'][number] {
  return {
    id: hit.id, accountNumber: hit.accountNumber, businessName: hit.businessName, phone: hit.phone,
    mobile: null, contactName: null, email: null, status: hit.status, termDays: hit.termDays,
    defaultSupplierWarrantyDays: null, balanceDueMinor: '0', balanceDue: 0,
  };
}

export interface PurchaseSuppliersPageProps {
  onNavigate: NavigateFn;
  initialSupplierId?: string;
  initialAction?: NavActionValue;
  actionSeq?: number;
  onConsumeAction?: () => void;
}

const HEADER = 'h-10 px-4 first:ps-6';

export function PurchaseSuppliersPage({
  onNavigate, initialSupplierId, initialAction, actionSeq, onConsumeAction,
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
  const prefetchStatement = usePrefetchSupplierStatement();
  const purchQuery = usePurchasesOverview({ limit: 200, slim: true, supplierId: paySupplierId ?? undefined }, Boolean(paySupplierId));
  const pending = useDirectoryPagePending(list, directory.data?.totalSuppliers, directory.isPlaceholderData);
  const eligible = isDirectoryLocalSearchEligible({ ...filters.params, sortBy: sort.activeSortBy, page: list.page, status: filters.status });
  const localSearch = useLocalPartySearch('suppliers', { query: list.search, serverPending: pending, eligible, pageSize: list.pageSize });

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
    return <QueryErrorState title={t('suppliers.loadFailed')} error={directory.error} onRetry={() => void directory.refetch()} />;
  }

  if (directory.isPending && !directory.data) {
    return <PageSkeleton variant="table" label={t('suppliers.loading')} />;
  }

  const { suppliers: serverSuppliers, totalSuppliers, totalPayables, showBalance } = directory.data;
  const suppliers: SupplierRow[] = localSearch.active
    ? mergeLocalPartyRows(localSearch.items, serverSuppliers, toLocalSupplierRow, (row, hit) => ({
      ...row, accountNumber: hit.accountNumber, businessName: hit.businessName, phone: hit.phone,
    }))
    : serverSuppliers;
  const tablePending = pending && !localSearch.active;
  const span = showBalance ? 6 : 5;
  const serverSubtitle = showBalance
    ? t('suppliers.subtitle', { count: totalSuppliers, amount: formatDisplayCurrency(totalPayables, currencyPrefix) })
    : totalSuppliers.toLocaleString();

  return (
    <div className="space-y-4">
      <Container>
        <ContainerHeader
          level="h1"
          title={t('suppliers.title')}
          subtitle={localSearch.active ? undefined : serverSubtitle}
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
          <Table>
            <TableHead>
              <tr>
                <SortableHeader {...sort} className={HEADER + ' w-32'} label={t('suppliers.columns.accountNo')} sortKey="code" />
                <SortableHeader {...sort} className={HEADER + ' min-w-64'} label={t('common:fields.supplier')} sortKey="name" />
                <SortableHeader {...sort} className={HEADER + ' w-60'} label={t('common:fields.phone')} sortKey="phone" />
                {showBalance && <SortableHeader {...sort} className={HEADER + ' w-44'} label={t('suppliers.columns.payableBalance')} sortKey="balance" align="end" />}
                <SortableHeader {...sort} className={HEADER + ' w-32'} label={t('common:fields.status')} sortKey="status" />
                <TableActionsHeaderCell />
              </tr>
            </TableHead>
            <TableBody aria-busy={pending}>
              {tablePending && <TableEmptyRow colSpan={span}><span role="status">{t('suppliers.loading')}</span></TableEmptyRow>}
              {!tablePending && suppliers.length === 0 && <TableEmptyRow colSpan={span}>{t('suppliers.empty')}</TableEmptyRow>}
              {!tablePending && suppliers.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-mono-num text-ui-fg-muted">{s.accountNumber}</TableCell>
                  <TableCell>
                    <button
                      type="button"
                      onMouseEnter={() => prefetchStatement(s.id)}
                      onFocus={() => prefetchStatement(s.id)}
                      onClick={() => setStatementId(s.id)}
                      className="max-w-64 cursor-pointer truncate font-medium text-ui-fg-base hover:text-ui-fg-interactive hover:underline"
                      title={s.businessName}
                    >
                      {s.businessName}
                    </button>
                    <p className="text-xs text-ui-fg-muted">
                      {s.balancePending ? '—' : t('suppliers.terms', { days: s.termDays, warranty: s.defaultSupplierWarrantyDays ?? 0 })}
                    </p>
                  </TableCell>
                  <TableCell>
                    <div className="w-52 [&_p]:truncate"><PartyContact party={s} /></div>
                  </TableCell>
                  {showBalance && (
                    <TableCell isNumeric>
                      {s.balancePending ? <span className="text-ui-fg-muted">—</span> : <Money amount={s.balanceDue} prefix={currencyPrefix} mode="signed" />}
                    </TableCell>
                  )}
                  <TableCell><StatusBadge status={s.status} /></TableCell>
                  <TableActionsCell>
                    <RowActionMenu
                      groups={[
                        [
                          { label: t('actions.statement'), icon: <FileText />, onClick: () => setStatementId(s.id) },
                          cards.action('suppliers', s.id, s.accountNumber),
                          { label: t('actions.pay'), icon: <Banknote />, disabled: review, onClick: () => setPaySupplierId(s.id) },
                        ],
                        [{ label: t('common:actions.edit'), icon: <Pencil />, disabled: review, onClick: () => setEditor({ mode: 'edit', id: s.id }) }],
                      ]}
                    />
                  </TableActionsCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
        {!localSearch.active && <PaginationBar flush page={list.page} pageSize={list.pageSize} total={totalSuppliers} onPageChange={list.setPage} />}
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
