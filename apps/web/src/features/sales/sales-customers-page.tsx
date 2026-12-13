import { useReviewMode } from '../../app/review-mode';
import { useEffect, useState } from 'react';
import { FileText, Pencil, Plus, Receipt } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency, isolateLtr } from '../../app/format-currency';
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
import { PartyMasterDrawer, type PartyEditorTarget } from '../masters/party-master-drawer';
import { useMasterCardPrint } from '../masters/use-master-card-print';
import { CustomerStatementModal } from './customer-statement-modal';
import { useSalesCustomers } from './sales-register.queries';

export interface SalesCustomersPageProps {
  onNavigate: NavigateFn;
  initialCustomerId?: string;
  initialAction?: NavActionValue;
  actionSeq?: number;
  onConsumeAction?: () => void;
}

export function SalesCustomersPage({
  onNavigate,
  initialCustomerId,
  initialAction,
  actionSeq,
  onConsumeAction,
}: SalesCustomersPageProps) {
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
    return (
      <QueryErrorState
        title={t('customers.loadFailed')}
        error={custQuery.error}
        onRetry={() => void custQuery.refetch()}
      />
    );
  }

  if (custQuery.isPending && !custQuery.data) {
    return <PageSkeleton variant="table" label={t('customers.loading')} />;
  }

  const customers = custQuery.data?.customers ?? [];
  const totalCustomers = custQuery.data?.totalCustomers ?? customers.length;
  const totalOpen = custQuery.data?.totalOpenBalance ?? 0;

  return (
    <div className="space-y-4">
      <Container>
        <ContainerHeader
          level="h1"
          title={t('customers.title')}
          subtitle={t('customers.subtitle', { count: totalCustomers, total: totalCustomers.toLocaleString(), balance: isolateLtr(formatDisplayCurrency(totalOpen, currencyPrefix)) })}
          actions={!review && (
            <Button size="sm" variant="primary" onClick={() => setEditor({ mode: 'create' })}>
              <Plus className="size-3.5" /> {t('customers.newCustomer')}
            </Button>
          )}
        />

        <ContainerSection>
          <PartyFilters filters={filters} placeholder={t('customers.searchPlaceholder')} />
        </ContainerSection>

        <TableContainer flush>
          <table className="w-full min-w-[760px] table-fixed text-start">
            <colgroup>
              <col style={{ width: '11%' }} />
              <col style={{ width: '26%' }} />
              <col style={{ width: '18%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: 84 }} />
            </colgroup>
            <thead>
              <tr>
                <SortableHeader {...sort} label={t('customers.columns.accountNo')} sortKey="code" />
                <SortableHeader {...sort} label={t('common:fields.customer')} sortKey="name" />
                <SortableHeader {...sort} label={t('common:fields.phone')} sortKey="phone" />
                <SortableHeader {...sort} label={t('customers.columns.creditLimit')} sortKey="creditLimit" align="end" />
                <SortableHeader {...sort} label={t('common:fields.balance')} sortKey="balance" align="end" />
                <SortableHeader {...sort} label={t('common:fields.status')} sortKey="status" />
                <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />
              </tr>
            </thead>
          <tbody aria-busy={pending}>
            {pending && <tr><td colSpan={7} className="px-4 py-3" role="status">{t('customers.loading')}</td></tr>}
            {!pending && customers.map((c) => {
              const items: ActionMenuItem[] = [
                { label: t('customers.statement'), icon: <FileText />, onClick: () => setStatementId(c.id) },
                { label: t('common:actions.edit'), icon: <Pencil />, disabled: review, onClick: () => setEditor({ mode: 'edit', id: c.id }) },
                { label: t('customers.receipt'), icon: <Receipt />, disabled: review, onClick: () => onNavigate('record-receipt', { customerId: c.id }) },
              ];

              return (
                <tr key={c.id}>
                  <td className="font-mono-num truncate px-3.5 py-2 text-[var(--ui-fg-muted)]">{c.accountNumber}</td>
                  <td className="px-3.5 py-2">
                    <button
                      type="button"
                      onClick={() => setStatementId(c.id)}
                      className="block max-w-full cursor-pointer truncate font-medium text-[var(--ui-fg-base)] hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
                      title={c.name}
                    >
                      {c.name}
                    </button>
                    <p className="truncate text-xs text-[var(--ui-fg-muted)]">{t('customers.term', { count: c.termDays })}</p>
                  </td>
                  <td className="truncate px-3.5 py-2 text-[var(--ui-fg-subtle)]"><PartyContact party={c} /></td>
                  <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end text-[var(--ui-fg-subtle)]">
                    {c.creditLimit > 0 ? formatDisplayCurrency(c.creditLimit, currencyPrefix) : '—'}
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-2 text-end">
                    <Money amount={c.openBalance} prefix={currencyPrefix} mode="party" />
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-2"><StatusBadge status={c.status} /></td>
                  <td className="whitespace-nowrap px-3.5 py-2 text-end">
                    <div className="inline-flex items-center justify-end gap-0.5">
                      {cards.button('customers', c.id, c.accountNumber)}
                      <ActionMenu variant="icon" ariaLabel={t('common:fields.actions')} items={items} />
                    </div>
                  </td>
                </tr>
              );
            })}
            </tbody>
          </table>
        </TableContainer>

        <PaginationBar flush page={list.page} pageSize={list.pageSize} total={totalCustomers} onPageChange={list.setPage} />
      </Container>

      <CustomerStatementModal customerId={statementId} onClose={() => setStatementId(null)} />
      {cards.preview}
      {!review && editor && <PartyMasterDrawer entity="customers" target={editor} onClose={() => setEditor(null)} />}
    </div>
  );
}
