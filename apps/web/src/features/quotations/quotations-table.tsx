import { QuotationBillingButton } from './quotation-billing-dialog';
import { Pencil, Printer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { NavigateFn } from '../../app/nav-items';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { Badge } from '../../components/ui/badge';
import { DateText } from '../../components/ui/date-text';
import { Money } from '../../components/ui/money';
import { SortableHeader, type SortDir } from '../../components/ui/sortable-header';
import { TableContainer } from '../../components/ui/table-container';
import { DocumentReviewButton } from '../governance/document-review';
import { QuotationStatusMenu } from './quotation-status-menu';
import type { QuotationListRow } from './quotations.api';

export interface QuotationsTableProps {
  rows: QuotationListRow[];
  currencyPrefix: string;
  sortBy: string;
  sortDir: SortDir;
  onSort: (key: string) => void;
  busy: boolean;
  onNavigate: NavigateFn;
  onApprove: (row: QuotationListRow) => void;
  onAction: (row: QuotationListRow, action: 'reject' | 'reopen' | 'convert') => void;
  onPrintQuote: (quoteId: string) => void;
  onPrintInvoice: (invoiceId: string) => void;
}

export function QuotationsTable({
  rows, currencyPrefix, sortBy, sortDir, onSort, busy, onNavigate, onApprove, onAction, onPrintQuote, onPrintInvoice,
}: QuotationsTableProps) {
  const { t } = useTranslation(['sales', 'common']);
  const sort = { activeSortBy: sortBy, activeSortDir: sortDir, onSort };

  return (
    <TableContainer>
      <table className="w-full min-w-[820px] table-fixed text-start">
        <colgroup>
          <col style={{ width: '11%' }} />
          <col style={{ width: '14%' }} />
          <col style={{ width: '11%' }} />
          <col style={{ width: '22%' }} />
          <col style={{ width: '7%' }} />
          <col style={{ width: '13%' }} />
          <col style={{ width: '12%' }} />
          <col style={{ width: 150 }} />
        </colgroup>
        <thead>
          <tr>
            <SortableHeader {...sort} label={t('common:fields.date')} sortKey="date" />
            <SortableHeader {...sort} label={t('quotations.columns.quotationNo')} sortKey="number" />
            <SortableHeader {...sort} label={t('quotations.columns.docNo')} sortKey="reference" />
            <SortableHeader {...sort} label={t('common:fields.customer')} sortKey="customer" />
            <SortableHeader {...sort} label={t('lines.columns.qty')} sortKey="qty" align="end" />
            <SortableHeader {...sort} label={t('common:fields.total')} sortKey="total" align="end" />
            <SortableHeader {...sort} label={t('common:fields.status')} sortKey="status" />
            <th className="px-3.5 py-2.5 text-end">{t('common:fields.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={8} className="px-4 py-10 text-center text-[13px] text-[var(--ui-fg-muted)]">
                {t('pipeline.noQuotations')}
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const items: ActionMenuItem[] = [
                {
                  label: row.status === 'in_progress' ? t('common:actions.edit') : t('quotations.actions.view'),
                  icon: <Pencil />,
                  onClick: () => onNavigate('sales-quotation-workbench', { quoteId: row.id }),
                },
              ];

              return (
                <tr key={row.id}>
                  <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-[var(--ui-fg-muted)]">
                    <DateText value={row.docDate} />
                  </td>
                  <td className="px-3.5 py-2 font-mono-num font-medium text-[var(--ui-fg-base)]">
                    <button
                      type="button"
                      onClick={() => onNavigate('sales-quotation-workbench', { quoteId: row.id })}
                      className="block max-w-full cursor-pointer truncate hover:text-emerald-600 dark:hover:text-emerald-400"
                    >
                      {row.docNumber}
                    </button>
                  </td>
                  <td className="truncate px-3.5 py-2 text-[var(--ui-fg-muted)]" title={row.reference}>
                    {row.reference || '—'}
                  </td>
                  <td className="px-3.5 py-2">
                    <span className="block truncate font-medium text-[var(--ui-fg-base)]" title={row.customerName}>{row.customerName}</span>
                    {row.customerAccountNo && (
                      <span className="font-mono-num block truncate text-xs text-[var(--ui-fg-muted)]">{row.customerAccountNo}</span>
                    )}
                  </td>
                  <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end text-[var(--ui-fg-subtle)]">{row.totalQty}</td>
                  <td className="whitespace-nowrap px-3.5 py-2 text-end"><Money amount={row.total} prefix={currencyPrefix} /></td>
                  <td className="px-3.5 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <QuotationStatusMenu
                        row={row}
                        busy={busy}
                        onApprove={() => onApprove(row)}
                        onConvert={() => onAction(row, 'convert')}
                        onReject={() => onAction(row, 'reject')}
                        onReopen={() => onAction(row, 'reopen')}
                        onPrintInvoice={onPrintInvoice}
                      />
                      {row.billingState && (
                        <Badge color="amber">{row.billingState === 'pending' ? t('billing.pending') : t('billing.authorized')}</Badge>
                      )}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-2 text-end">
                    <div className="inline-flex items-center justify-end gap-0.5">
                      {(row.status === 'in_progress' || row.status === 'accepted') && <QuotationBillingButton quote={row} />}
                      <DocumentReviewButton id={row.id} status={row.status} type="SQ" />
                      <button
                        type="button"
                        aria-label={t('common:actions.print')}
                        title={t('common:actions.print')}
                        onClick={() => onPrintQuote(row.id)}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]"
                      >
                        <Printer className="size-3.5" />
                      </button>
                      <ActionMenu variant="icon" ariaLabel={t('common:fields.actions')} items={items} />
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </TableContainer>
  );
}
