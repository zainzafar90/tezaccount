import { Ban, CheckCircle2, FileText, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCurrency, formatDisplayCurrency } from '../../app/format-currency';
import { Badge } from '../../components/ui/badge';
import { cn } from '../../components/ui/cn';
import { DateText } from '../../components/ui/date-text';
import { Money } from '../../components/ui/money';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { useRegisterColumns } from '../views/register-columns';
import type { SalesReceiptsRegisterResponse } from './sales-activity.api';
import { paymentModeKey } from './sales-activity.api';

export type SalesReceiptRow = SalesReceiptsRegisterResponse['receipts'][number];

export interface SalesReceiptsTableProps {
  rows: SalesReceiptRow[];
  columns: ReturnType<typeof useRegisterColumns>;
  currencyPrefix: string;
  review: boolean;
  onPdf: (row: SalesReceiptRow) => void;
  onApply: (row: SalesReceiptRow) => void;
  onRefund: (row: SalesReceiptRow) => void;
  onVoid: (row: SalesReceiptRow) => void;
}

export function SalesReceiptsTable({
  rows, columns, currencyPrefix, review, onPdf, onApply, onRefund, onVoid,
}: SalesReceiptsTableProps) {
  const { t } = useTranslation(['sales', 'common']);

  return (
    <TableContainer flush>
      <Table style={columns.style} className={cn(columns.wrap, '[&_thead_th:first-child]:ps-6')}>
        {columns.widths}
        <TableHead>
          <tr>
            {columns.headers}
            <TableActionsHeaderCell />
          </tr>
        </TableHead>
        <TableBody>
          {rows.length === 0 && <TableEmptyRow colSpan={columns.span}>{t('receipts.empty')}</TableEmptyRow>}
          {rows.map((r) => {
            const isVoided = r.status === 'voided';
            const modeKey = paymentModeKey(r.paymentMode);
            const visibleInvs = r.allocatedInvoices.slice(0, 3);
            const extraInvCount = Math.max(0, r.allocatedInvoices.length - 3);
            const canSettle = !review && !isVoided && r.unallocated > 0;

            return (
              <TableRow key={r.id} data-voided={isVoided ? 'true' : undefined} className={isVoided ? 'opacity-65 [&_td:not(:last-child)]:line-through' : undefined}>
                <TableCell hidden={columns.hidden('date')} className="w-44">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="font-mono-num font-medium text-ui-fg-base">{r.voucherNo}</span>
                    {isVoided && <StatusBadge status="voided" />}
                  </div>
                  <p className="text-xs text-ui-fg-muted"><DateText value={r.receiptDate} /></p>
                  {r.reference && <p className="max-w-34 truncate text-xs text-ui-fg-muted" title={r.reference}>{t('invoices.columns.docNo')} {r.reference}</p>}
                  {r.notes && <p className="max-w-34 truncate text-xs text-ui-fg-muted" title={r.notes}>{r.notes}</p>}
                </TableCell>
                <TableCell hidden={columns.hidden('customer')} className="min-w-36">
                  <p className="max-w-36 truncate font-medium text-ui-fg-base" title={r.customerName}>{r.customerName}</p>
                  <p className="text-xs text-ui-fg-muted">
                    <span className="font-mono-num">{r.customerAccountNo}</span>
                    {r.divisions && r.divisions.length > 0 && ` · ${r.divisions.join(', ')}`}
                  </p>
                </TableCell>
                <TableCell hidden={columns.hidden('paymentMode')} className="w-44">
                  <p className="max-w-36 truncate" title={r.bankName}>{r.bankName}</p>
                  <p className="text-xs text-ui-fg-muted">{modeKey ? t(modeKey) : r.paymentMode.replace('_', ' ')}</p>
                </TableCell>
                <TableCell hidden={columns.hidden('invoices')} className="w-44 whitespace-normal" title={r.allocatedInvoices.join(', ')}>
                  <span className="flex flex-wrap items-center gap-1.5 font-mono-num">
                    {visibleInvs.length > 0
                      ? visibleInvs.map((number) => <span key={number} className="whitespace-nowrap">{number}</span>)
                      : t('receipts.advanceCredit')}
                    {extraInvCount > 0 && <Badge color="zinc">+{extraInvCount}</Badge>}
                    {r.unallocated > 0 && !isVoided && (
                      <Badge color="amber">
                        {t('receipts.advance')} <span dir="ltr">{formatDisplayCurrency(r.unallocated, currencyPrefix)}</span>
                      </Badge>
                    )}
                  </span>
                </TableCell>
                <TableCell hidden={columns.hidden('cashAmount')} isNumeric className="w-34">
                  <Money amount={r.cashAmount} prefix={currencyPrefix} className="text-ui-fg-base" />
                </TableCell>
                <TableCell hidden={columns.hidden('whtAmount')} isNumeric className="w-32 text-ui-fg-muted">
                  {r.whtAmount > 0 ? formatCurrency(r.whtAmount, '') : '—'}
                </TableCell>
                <TableCell hidden={columns.hidden('totalSettled')} isNumeric className="w-34">
                  <Money amount={r.totalSettled} prefix={currencyPrefix} mode="signed" />
                </TableCell>
                <TableActionsCell>
                  <div className="inline-flex items-center justify-end gap-1.5">
                    {isVoided && columns.hidden('date') && <StatusBadge status="voided" />}
                    <RowActionMenu
                      groups={[
                        [{ label: t('receipts.pdf'), icon: <FileText />, onClick: () => onPdf(r) }],
                        [
                          canSettle && { label: t('receipts.apply'), icon: <CheckCircle2 />, onClick: () => onApply(r) },
                          canSettle && { label: t('receipts.refund'), icon: <RotateCcw />, onClick: () => onRefund(r) },
                        ],
                        [!review && !isVoided && { label: t('common:actions.void'), icon: <Ban />, danger: true, onClick: () => onVoid(r) }],
                      ]}
                    />
                  </div>
                </TableActionsCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
