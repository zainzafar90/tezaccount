import { FileText, Pencil, Plus, Receipt } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency, isolateLtr } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { NavActionValue, NavigateFn } from '../../app/nav-items';
import { useReviewMode } from '../../app/review-mode';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Money } from '../../components/ui/money';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { RowActionMenu, type RowAction } from '../../components/ui/row-action-menu';
import { SortableHeader, type SortableHeaderProps } from '../../components/ui/sortable-header';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { PartyContact, PartyFilters, useDirectoryFilters, useDirectoryPagePending } from '../masters/directory-filters';
import type { SearchPartyHit } from '../masters/masters-search.api';
import { PartyMasterDrawer, type PartyEditorTarget } from '../masters/party-master-drawer';
import { isDirectoryLocalSearchEligible, mergeLocalPartyRows, useLocalPartySearch } from '../masters/use-local-party-search';
import { useMasterCardPrint } from '../masters/use-master-card-print';
import { CustomerStatementModal } from './customer-statement-modal';
import type { SalesCustomersResponse } from './sales-activity.api';
import { usePrefetchCustomerStatement, useSalesCustomers } from './sales-register.queries';

type CustomerRow = SalesCustomersResponse['customers'][number] & { balancePending?: boolean };

function toLocalCustomerRow(hit: SearchPartyHit): SalesCustomersResponse['customers'][number] {
  return {
    id: hit.id, accountNumber: hit.accountNumber, name: hit.businessName, phone: hit.phone,
    mobile: null, contactName: null, email: null, status: hit.status, termDays: hit.termDays,
    creditLimit: hit.creditLimit ?? 0, openBalance: 0, defaultDiscountPct: hit.defaultDiscountPct ?? 0,
  };
}

interface SalesCustomersTableProps {
  customers: CustomerRow[];
  sort: Pick<SortableHeaderProps, 'activeSortBy' | 'activeSortDir' | 'onSort'>;
  pending: boolean;
  busy: boolean;
  review: boolean;
  cardAction: (id: string, code: string) => RowAction | null;
  onEdit: (id: string) => void;
  onStatement: (id: string) => void;
  onReceipt: (id: string) => void;
}

const HEADER = 'h-10 px-4 first:ps-6';

function SalesCustomersTable({
  customers, sort, pending, busy, review, cardAction, onEdit, onStatement, onReceipt,
}: SalesCustomersTableProps) {
  const { t } = useTranslation(['sales', 'common']);
  const { currencyPrefix } = useLocale();
  const prefetchStatement = usePrefetchCustomerStatement();

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <SortableHeader {...sort} className={HEADER + ' w-32'} label={t('customers.columns.accountNo')} sortKey="code" />
            <SortableHeader {...sort} className={HEADER + ' min-w-56'} label={t('common:fields.customer')} sortKey="name" />
            <SortableHeader {...sort} className={HEADER + ' w-60'} label={t('common:fields.phone')} sortKey="phone" />
            <SortableHeader {...sort} className={HEADER + ' w-36'} label={t('customers.columns.creditLimit')} sortKey="creditLimit" align="end" />
            <SortableHeader {...sort} className={HEADER + ' w-44'} label={t('common:fields.balance')} sortKey="balance" align="end" />
            <SortableHeader {...sort} className={HEADER + ' w-32'} label={t('common:fields.status')} sortKey="status" />
            <TableActionsHeaderCell />
          </tr>
        </TableHead>
        <TableBody aria-busy={busy}>
          {pending && <TableEmptyRow colSpan={7}><span role="status">{t('customers.loading')}</span></TableEmptyRow>}
          {!pending && customers.length === 0 && <TableEmptyRow colSpan={7}>{t('customers.empty')}</TableEmptyRow>}
          {!pending && customers.map((c) => (
            <TableRow key={c.id}>
              <TableCell className="font-mono-num text-ui-fg-muted">{c.accountNumber}</TableCell>
              <TableCell>
                <button
                  type="button" onClick={() => onStatement(c.id)} title={c.name}
                  onMouseEnter={() => prefetchStatement(c.id)} onFocus={() => prefetchStatement(c.id)}
                  className="max-w-64 cursor-pointer truncate font-medium text-ui-fg-base hover:text-ui-fg-interactive hover:underline"
                >
                  {c.name}
                </button>
                <p className="text-xs text-ui-fg-muted">{t('customers.term', { count: c.termDays })}</p>
              </TableCell>
              <TableCell>
                <div className="w-52 [&_p]:truncate"><PartyContact party={c} /></div>
              </TableCell>
              <TableCell isNumeric>{c.creditLimit > 0 ? formatDisplayCurrency(c.creditLimit, currencyPrefix) : '—'}</TableCell>
              <TableCell isNumeric>
                {c.balancePending ? <span className="text-ui-fg-muted">—</span> : <Money amount={c.openBalance} prefix={currencyPrefix} mode="party" />}
              </TableCell>
              <TableCell><StatusBadge status={c.status} /></TableCell>
              <TableActionsCell>
                <RowActionMenu
                  groups={[
                    [
                      { label: t('customers.statement'), icon: <FileText />, onClick: () => onStatement(c.id) },
                      cardAction(c.id, c.accountNumber),
                      { label: t('invoices.recordReceipt'), icon: <Receipt />, disabled: review, onClick: () => onReceipt(c.id) },
                    ],
                    [{ label: t('common:actions.edit'), icon: <Pencil />, disabled: review, onClick: () => onEdit(c.id) }],
                  ]}
                />
              </TableActionsCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export interface SalesCustomersPageProps {
  onNavigate: NavigateFn;
  initialCustomerId?: string;
  initialAction?: NavActionValue;
  actionSeq?: number;
  onConsumeAction?: () => void;
}

export function SalesCustomersPage({ onNavigate, initialCustomerId, initialAction, actionSeq, onConsumeAction }: SalesCustomersPageProps) {
  const { currencyPrefix } = useLocale();
  const review = useReviewMode();
  const { t } = useTranslation(['sales', 'common']);
  const filters = useDirectoryFilters('party');
  const cards = useMasterCardPrint();
  const { list, sort } = filters;
  const [statementId, setStatementId] = useState<string | null>(initialCustomerId ?? null);
  const [editor, setEditor] = useState<PartyEditorTarget | null>(null);
  const custQuery = useSalesCustomers(filters.params);
  const pending = useDirectoryPagePending(list, custQuery.data?.totalCustomers, custQuery.isPlaceholderData);
  const eligible = isDirectoryLocalSearchEligible({ ...filters.params, sortBy: sort.activeSortBy, page: list.page, status: filters.status });
  const localSearch = useLocalPartySearch('customers', { query: list.search, serverPending: pending, eligible, pageSize: list.pageSize });

  useEffect(() => {
    if (initialCustomerId) {
      setStatementId(initialCustomerId);
    }
  }, [initialCustomerId, actionSeq]);

  useEffect(() => {
    if (initialAction === 'new') {
      setEditor({ mode: 'create' });
      onConsumeAction?.();
    }
  }, [initialAction, actionSeq, onConsumeAction]);

  if (custQuery.isError && !custQuery.data) {
    return <QueryErrorState title={t('customers.loadFailed')} error={custQuery.error} onRetry={() => void custQuery.refetch()} />;
  }

  if (custQuery.isPending && !custQuery.data) {
    return <PageSkeleton variant="table" label={t('customers.loading')} />;
  }

  const serverCustomers = custQuery.data?.customers ?? [];
  const customers: CustomerRow[] = localSearch.active
    ? mergeLocalPartyRows(localSearch.items, serverCustomers, toLocalCustomerRow, (row, hit) => ({
      ...row, accountNumber: hit.accountNumber, name: hit.businessName, phone: hit.phone,
    }))
    : serverCustomers;
  const totalCustomers = custQuery.data?.totalCustomers ?? serverCustomers.length;
  const totalOpen = custQuery.data?.totalOpenBalance ?? 0;
  const tablePending = pending && !localSearch.active;

  return (
    <div className="space-y-4">
      <Container>
        <ContainerHeader
          level="h1"
          title={t('customers.title')}
          subtitle={localSearch.active ? undefined : t('customers.subtitle', { count: totalCustomers, total: totalCustomers.toLocaleString(), balance: isolateLtr(formatDisplayCurrency(totalOpen, currencyPrefix)) })}
          actions={!review && (
            <Button size="sm" variant="primary" onClick={() => setEditor({ mode: 'create' })}>
              <Plus className="size-3.5" /> {t('customers.newCustomer')}
            </Button>
          )}
        />
        <ContainerSection>
          <PartyFilters filters={filters} placeholder={t('customers.searchPlaceholder')} />
        </ContainerSection>
        <SalesCustomersTable
          customers={customers} sort={sort} pending={tablePending} busy={pending} review={review}
          cardAction={(id, code) => cards.action('customers', id, code)} onEdit={(id) => setEditor({ mode: 'edit', id })}
          onStatement={setStatementId} onReceipt={(id) => onNavigate('record-receipt', { customerId: id })}
        />
        {!localSearch.active && <PaginationBar flush page={list.page} pageSize={list.pageSize} total={totalCustomers} onPageChange={list.setPage} />}
      </Container>
      <CustomerStatementModal customerId={statementId} onClose={() => setStatementId(null)} />
      {cards.preview}
      {!review && editor && <PartyMasterDrawer entity="customers" target={editor} onClose={() => setEditor(null)} />}
    </div>
  );
}
