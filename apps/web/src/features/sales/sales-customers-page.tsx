import { ActionMenu, RowAction } from '../../components/ui/action-menu';
import { useReviewMode } from '../../app/review-mode';
import { useEffect, useState } from 'react';
import { FileText, Pencil, Plus, Receipt } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency, isolateLtr } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { NavActionValue, NavigateFn } from '../../app/nav-items';
import { Button } from '../../components/ui/button';
import { SortableHeader } from '../../components/ui/sortable-header';
import { StatusBadge } from '../../components/ui/status-badge';
import { PartyContact, PartyFilters, useDirectoryFilters, useDirectoryPagePending } from '../masters/directory-filters';
import { Money } from '../../components/ui/money';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { SectionHeader } from '../../components/ui/section-header';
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
    <div className="ui-register ui-card">
      <SectionHeader
        title={t('customers.title')}
        subtitle={t('customers.subtitle', { count: totalCustomers, total: totalCustomers.toLocaleString(), balance: isolateLtr(formatDisplayCurrency(totalOpen, currencyPrefix)) })}
        actions={!review &&
          <Button
            size="xs"
            variant="primary"
            onClick={() => setEditor({ mode: 'create' })}
          >
            <Plus className="size-3.5" /> {t('customers.newCustomer')}
          </Button>
        }
      />

      <PartyFilters filters={filters} placeholder={t('customers.searchPlaceholder')} />

      <div className="overflow-x-auto rounded-xl border border-zinc-950/10 bg-white dark:border-white/10 dark:bg-zinc-900/60">
        <table className="ui-fixed w-full min-w-[1040px] text-start text-xs">
          <thead>
            <tr className="border-b border-zinc-950/10 bg-zinc-50/70 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:border-white/10 dark:bg-white/[3%] dark:text-zinc-400">
              <SortableHeader {...sort} label={t('customers.columns.accountNo')} sortKey="code" />
              <SortableHeader {...sort} label={t('common:fields.customer')} sortKey="name" />
              <SortableHeader {...sort} label={t('common:fields.phone')} sortKey="phone" />
              <SortableHeader {...sort} label={t('customers.columns.creditLimit')} sortKey="creditLimit" align="end" />
              <SortableHeader {...sort} label={t('common:fields.balance')} sortKey="balance" align="end" />
              <SortableHeader {...sort} label={t('common:fields.status')} sortKey="status" />
              <th className="ui-actions" aria-label={t('common:fields.actions')} />
            </tr>
          </thead>
          <tbody aria-busy={pending} className="divide-y divide-zinc-950/5 dark:divide-white/5">
            {pending && <tr><td colSpan={7} className="px-4 py-3" role="status">{t('customers.loading')}</td></tr>}
            {!pending && customers.map((c) => (
              <tr key={c.id} className="hover:bg-zinc-950/[2%] dark:hover:bg-white/[2%]">
                <td className="px-4 py-3 text-zinc-500">
                  <span className="block font-mono-num">{c.accountNumber}</span>
                </td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setStatementId(c.id)}
                    className="cursor-pointer font-semibold text-zinc-950 hover:text-emerald-700 hover:underline dark:text-white dark:hover:text-emerald-400"
                  >
                    {c.name}
                  </button>
                  <p className="text-[11px] text-zinc-500">{t('customers.term', { count: c.termDays })}</p>
                </td>
                <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400"><PartyContact party={c} /></td>
                <td className="font-mono-num px-4 py-3 text-end text-zinc-600 dark:text-zinc-400">
                  {c.creditLimit > 0 ? formatDisplayCurrency(c.creditLimit, currencyPrefix) : '—'}
                </td>
                <td className="px-4 py-3 text-end">
                  <Money amount={c.openBalance} prefix={currencyPrefix} mode="party" />
                </td>
                <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
                <td className="px-4 py-3 text-end">
                  <ActionMenu>
                    <RowAction disabled={review} onClick={() => setEditor({ mode: 'edit', id: c.id })}>
                      <Pencil className="size-3" /> {t('common:actions.edit')}
                    </RowAction>
                    <RowAction onClick={() => setStatementId(c.id)}>
                      <FileText className="size-3" /> {t('customers.statement')}
                    </RowAction>
                    <RowAction disabled={review} onClick={() => onNavigate('record-receipt', { customerId: c.id })}>
                      <Receipt className="size-3" /> {t('customers.receipt')}
                    </RowAction>
                    {cards.action('customers', c.id, c.accountNumber)}
                  </ActionMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <PaginationBar page={list.page} pageSize={list.pageSize} total={totalCustomers} onPageChange={list.setPage} />

      <CustomerStatementModal customerId={statementId} onClose={() => setStatementId(null)} />
      {cards.preview}
      {!review && editor && <PartyMasterDrawer entity="customers" target={editor} onClose={() => setEditor(null)} />}
    </div>
  );
}
