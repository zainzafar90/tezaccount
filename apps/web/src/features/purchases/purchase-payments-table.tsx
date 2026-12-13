import { Ban, FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCurrency, formatDisplayCurrency } from '../../app/format-currency';
import { Badge } from '../../components/ui/badge';
import { DateText } from '../../components/ui/date-text';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import { PURCHASE_REGISTER_HEAD, type PurchaseRegisterColumns } from './purchase-register-head';
import type { PurchasesOverviewDto } from './purchases.types';

export interface PurchasePdfTarget {
  documentType?: 'VI' | 'VC' | 'VP' | 'GRNVI';
  title: string;
  url: string;
  filename: string;
  supportsThermal: boolean;
  sharePhone?: string;
  summary?: string;
}

interface PurchasePaymentsTableProps {
  payments: PurchasesOverviewDto['payments'];
  columns: PurchaseRegisterColumns;
  supById: Map<string, PurchasesOverviewDto['suppliers'][number]>;
  currencyPrefix: string;
  today: string;
  hideCost?: boolean;
  canVoid?: boolean;
  onOpenPdf: (target: PurchasePdfTarget) => void;
  onOpenVoid: (target: VoidDocumentTarget) => void;
}

export function PurchasePaymentsTable({
  payments,
  columns,
  supById,
  currencyPrefix,
  today,
  hideCost = false,
  canVoid = true,
  onOpenPdf,
  onOpenVoid,
}: PurchasePaymentsTableProps) {
  const { t } = useTranslation(['purchases', 'common']);

  return (
    <TableContainer flush className={PURCHASE_REGISTER_HEAD}>
      <Table style={columns.style} className={columns.wrap}>
        {columns.widths}
        <TableHead>
          <tr>
            {columns.headers}
            <TableActionsHeaderCell />
          </tr>
        </TableHead>
        <TableBody>
          {payments.length === 0 && <TableEmptyRow colSpan={columns.span}>{t('payments.empty')}</TableEmptyRow>}
          {payments.map((pay) => {
            const sup = supById.get(pay.supplierId);
            const isVoided = pay.status === 'voided';
            const isForeign = Boolean(pay.currencyCode && pay.currencyCode !== 'PKR');
            const payPrefix = isForeign ? (pay.currencyCode ?? currencyPrefix) : currencyPrefix;
            const fxGl = pay.realizedFxGainLoss ?? 0;
            const sub = pay.notes || pay.reference;

            return (
              <TableRow key={pay.id} className={isVoided ? 'opacity-55' : undefined}>
                <TableCell hidden={columns.hidden('voucherNo')} className="min-w-44">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-num font-medium text-ui-fg-base">{pay.voucherNo}</span>
                    {isForeign && <Badge color="sky">{pay.currencyCode}</Badge>}
                    {isVoided && <StatusBadge status="voided" />}
                  </div>
                  {sub && <p className="max-w-56 truncate text-xs text-ui-fg-muted" title={sub}>{sub}</p>}
                </TableCell>
                <TableCell hidden={columns.hidden('supplier')} className="min-w-48">
                  <span className="block max-w-60 truncate text-ui-fg-base" title={pay.supplierName}>{pay.supplierName}</span>
                </TableCell>
                <TableCell hidden={columns.hidden('date')} className="w-28 font-mono-num whitespace-nowrap"><DateText value={pay.paymentDate} /></TableCell>
                {!hideCost && (
                  <>
                    <TableCell hidden={columns.hidden('cashAmount')} isNumeric className="w-36 text-ui-fg-base">
                      <div>{formatDisplayCurrency(isForeign ? (pay.cashAmountTxn ?? pay.cashAmount) : pay.cashAmount, payPrefix)}</div>
                      {isForeign && <div className="text-xs text-ui-fg-muted">{formatDisplayCurrency(pay.cashAmount, currencyPrefix)}</div>}
                    </TableCell>
                    <TableCell hidden={columns.hidden('wht')} isNumeric className="w-28 text-ui-fg-muted">
                      {pay.whtAmount > 0 ? formatCurrency(pay.whtAmount, '') : '—'}
                    </TableCell>
                    <TableCell hidden={columns.hidden('totalSettled')} isNumeric className="w-36 font-medium text-emerald-700 dark:text-emerald-400">
                      <div>{formatDisplayCurrency(pay.totalSettled, currencyPrefix)}</div>
                      {fxGl !== 0 && (
                        <div className={`text-xs ${fxGl > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          FX {fxGl > 0 ? '+' : ''}{formatDisplayCurrency(fxGl, currencyPrefix)}
                        </div>
                      )}
                    </TableCell>
                  </>
                )}
                <TableActionsCell>
                  <RowActionMenu
                    groups={[
                      [!hideCost && {
                        label: t('actions.paymentPdf'), icon: <FileText />, onClick: () => onOpenPdf({
                          title: t('payments.pdfTitle', { number: pay.voucherNo }),
                          url: `/api/purchases/payments/${encodeURIComponent(pay.id)}/pdf`,
                          filename: pay.voucherNo,
                          supportsThermal: true,
                          documentType: 'VP',
                          sharePhone: sup?.phone ?? undefined,
                          summary: t('payments.summary', {
                            number: pay.voucherNo,
                            supplier: pay.supplierName,
                            settled: formatDisplayCurrency(pay.totalSettled, currencyPrefix),
                          }),
                        }),
                      }],
                      [canVoid && !isVoided && {
                        label: t('common:actions.void'), icon: <Ban />, danger: true, onClick: () => onOpenVoid({
                          title: t('payments.voidTitle', { number: pay.voucherNo }),
                          endpoint: `/api/purchases/payments/${encodeURIComponent(pay.id)}/void`,
                          voucherNo: pay.voucherNo,
                          defaultDate: today,
                        }),
                      }],
                    ]}
                  />
                </TableActionsCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
