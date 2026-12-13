import { useTranslation } from 'react-i18next';
import type { NavigateFn } from '../../app/nav-items';
import { DocumentReviewButton } from '../governance/document-review';
import { Badge } from '../../components/ui/badge';
import { DateText } from '../../components/ui/date-text';
import { Money } from '../../components/ui/money';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { SortableHeader, type SortDir } from '../../components/ui/sortable-header';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { useQuotationBillingAccess } from './quotation-billing-dialog';
import { quotationRowActions } from './quotation-row-actions';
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
  onBilling: (row: QuotationListRow) => void;
  onPrintQuote: (quoteId: string) => void;
  onPrintInvoice: (invoiceId: string) => void;
}

const HEADER = 'h-10 px-4 first:ps-6';

export function QuotationsTable({
  rows, currencyPrefix, sortBy, sortDir, onSort, busy, onNavigate, onApprove, onAction, onBilling, onPrintQuote, onPrintInvoice,
}: QuotationsTableProps) {
  const { t } = useTranslation(['sales', 'common']);
  const { canRequest } = useQuotationBillingAccess();
  const sort = { activeSortBy: sortBy, activeSortDir: sortDir, onSort };

  function openQuote(row: QuotationListRow) {
    onNavigate('sales-quotation-workbench', { quoteId: row.id });
  }

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <SortableHeader {...sort} className={HEADER + ' w-32'} label={t('common:fields.date')} sortKey="date" />
            <SortableHeader {...sort} className={HEADER + ' w-44'} label={t('quotations.columns.quotationNo')} sortKey="number" />
            <SortableHeader {...sort} className={HEADER + ' w-36'} label={t('quotations.columns.docNo')} sortKey="reference" />
            <SortableHeader {...sort} className={HEADER + ' min-w-48'} label={t('common:fields.customer')} sortKey="customer" />
            <SortableHeader {...sort} className={HEADER + ' w-24'} label={t('lines.columns.qty')} sortKey="qty" align="end" />
            <SortableHeader {...sort} className={HEADER + ' w-40'} label={t('common:fields.total')} sortKey="total" align="end" />
            <SortableHeader {...sort} className={HEADER + ' w-44'} label={t('common:fields.status')} sortKey="status" />
            <TableActionsHeaderCell />
          </tr>
        </TableHead>
        <TableBody>
          {rows.length === 0 && <TableEmptyRow colSpan={8}>{t('pipeline.noQuotations')}</TableEmptyRow>}
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="font-mono-num"><DateText value={row.docDate} /></TableCell>
              <TableCell>
                <button
                  type="button"
                  onClick={() => openQuote(row)}
                  className="cursor-pointer font-mono-num font-medium text-ui-fg-base hover:text-ui-fg-interactive hover:underline"
                >
                  {row.docNumber}
                </button>
              </TableCell>
              <TableCell>
                <span className="block max-w-36 truncate" title={row.reference}>{row.reference || '—'}</span>
              </TableCell>
              <TableCell>
                <p className="max-w-48 truncate font-medium text-ui-fg-base" title={row.customerName}>{row.customerName}</p>
                {row.customerAccountNo && <p className="font-mono-num text-xs text-ui-fg-muted">{row.customerAccountNo}</p>}
              </TableCell>
              <TableCell isNumeric>{row.totalQty}</TableCell>
              <TableCell isNumeric><Money amount={row.total} prefix={currencyPrefix} /></TableCell>
              <TableCell>
                <StatusBadge status={row.status} />
                {row.billingState && (
                  <div><Badge color="amber">{row.billingState === 'pending' ? t('billing.pending') : t('billing.authorized')}</Badge></div>
                )}
                {row.status === 'invoiced' && row.convertedInvoiceNumber && (
                  <p className="ps-3.5 font-mono-num text-xs text-ui-fg-muted">{row.convertedInvoiceNumber}</p>
                )}
                <div className="mt-1 empty:hidden"><DocumentReviewButton id={row.id} status={row.status} type="SQ" /></div>
              </TableCell>
              <TableActionsCell>
                <RowActionMenu
                  groups={quotationRowActions(row, {
                    busy,
                    canRequestBilling: canRequest,
                    onOpen: () => openQuote(row),
                    onPrint: () => onPrintQuote(row.id),
                    onPrintInvoice,
                    onApprove: () => onApprove(row),
                    onConvert: () => onAction(row, 'convert'),
                    onBilling: () => onBilling(row),
                    onReject: () => onAction(row, 'reject'),
                    onReopen: () => onAction(row, 'reopen'),
                  }, t)}
                />
              </TableActionsCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
