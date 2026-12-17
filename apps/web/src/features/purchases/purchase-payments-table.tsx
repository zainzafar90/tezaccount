import { PAYMENT_MODES } from '@tezaccount/shared';
import type { ReactNode } from 'react';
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
import type { useRegisterColumns } from '../views/register-columns';
import type { PurchasesOverviewDto } from './purchases.types';

export type PurchaseRegisterColumns = ReturnType<typeof useRegisterColumns>;

/* Aligns register header padding with TableCell */
export const PURCHASE_REGISTER_HEAD =
  '[&_thead_th]:h-10 [&_thead_th]:py-0 [&_thead_th]:px-4 [&_thead_th:first-child]:ps-6 [&_thead_th:last-child]:pe-6';

export interface PurchasePdfTarget {
  documentType?: 'VI' | 'VC' | 'VP' | 'GRNVI';
  title: string;
  url: string;
  filename: string;
  supportsThermal: boolean;
  sharePhone?: string;
  summary?: string;
}

export function PurchaseRegisterTable({ columns, empty, children }: { columns: PurchaseRegisterColumns; empty: ReactNode; children: ReactNode }) {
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
          {empty && <TableEmptyRow colSpan={columns.span}>{empty}</TableEmptyRow>}
          {children}
        </TableBody>
      </Table>
    </TableContainer>
  );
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
  payments, columns, supById, currencyPrefix, today, hideCost = false, canVoid = true, onOpenPdf, onOpenVoid,
}: PurchasePaymentsTableProps) {
  const { t } = useTranslation(['purchases', 'sales', 'common']);

  return (
    <PurchaseRegisterTable columns={columns} empty={payments.length === 0 && t('payments.empty')}>
      {payments.map((pay) => {
        const sup = supById.get(pay.supplierId);
        const isVoided = pay.status === 'voided';
        const isForeign = Boolean(pay.currencyCode && pay.currencyCode !== 'PKR');
        const payPrefix = isForeign ? (pay.currencyCode ?? currencyPrefix) : currencyPrefix;
        const fxGl = pay.realizedFxGainLoss ?? 0;
        const cashPrimaryText = formatDisplayCurrency(isForeign ? (pay.cashAmountTxn ?? pay.cashAmount) : pay.cashAmount, payPrefix);
        const cashBaseText = isForeign ? formatDisplayCurrency(pay.cashAmount, currencyPrefix) : '';
        const whtText = pay.whtAmount > 0 ? formatCurrency(pay.whtAmount, '') : '—';
        const settledText = formatDisplayCurrency(pay.totalSettled, currencyPrefix);
        const fxText = fxGl !== 0 ? `FX ${fxGl > 0 ? '+' : ''}${formatDisplayCurrency(fxGl, currencyPrefix)}` : '';
        const sub = pay.notes || pay.reference;
        const knownMode = PAYMENT_MODES.find((m) => m === pay.paymentMode);
        const modeText = knownMode ? t(`sales:paymentModes.${knownMode}`) : (pay.paymentMode ?? '').replace(/_/g, ' ');
        const bills = pay.allocatedBills ?? [];
        const visibleBills = bills.slice(0, 3);
        const extraBillCount = Math.max(0, bills.length - 3);
        const divisions = pay.divisions ?? [];
        const allocTitle = !hideCost && pay.allocations?.length
          ? pay.allocations.map((a) => `${a.billNumber} (${a.unitName}: ${formatCurrency(a.allocated, '')})`).join(', ')
          : bills.join(', ');

        return (
          <TableRow key={pay.id} data-voided={isVoided ? 'true' : undefined} className={isVoided ? 'opacity-65 [&_td:not(:last-child)]:line-through' : undefined}>
            <TableCell hidden={columns.hidden('voucherNo')} className="min-w-44">
              <div className="flex items-center gap-1.5">
                <span className="font-mono-num font-medium text-ui-fg-base">{pay.voucherNo}</span>
                {isForeign && <Badge color="sky">{pay.currencyCode}</Badge>}
                {isVoided && <StatusBadge status="voided" />}
              </div>
              {sub && <p className="max-w-56 truncate text-xs text-ui-fg-muted" title={sub}>{sub}</p>}
            </TableCell>
            <TableCell hidden={columns.hidden('supplier')} className="min-w-44">
              <span className="block max-w-56 truncate font-medium text-ui-fg-base" title={pay.supplierName}>{pay.supplierName}</span>
              {divisions.length > 0 && (
                <p className="max-w-56 truncate text-xs text-ui-fg-muted" title={divisions.join(', ')}>{divisions.join(', ')}</p>
              )}
            </TableCell>
            <TableCell hidden={columns.hidden('date')} className="w-28 font-mono-num whitespace-nowrap"><DateText value={pay.paymentDate} /></TableCell>
            <TableCell hidden={columns.hidden('paymentMode')} className="w-44">
              <p className="max-w-40 truncate text-ui-fg-base" title={pay.bankName ?? '—'}>{pay.bankName ?? '—'}</p>
              {modeText && <p className="text-xs text-ui-fg-muted">{modeText}</p>}
            </TableCell>
            <TableCell hidden={columns.hidden('bills')} className="w-44 whitespace-normal" title={allocTitle}>
              <span className="flex flex-wrap items-center gap-1.5 font-mono-num">
                {visibleBills.length > 0
                  ? visibleBills.map((num) => <span key={num} className="whitespace-nowrap">{num}</span>)
                  : t('payments.advanceCredit')}
                {extraBillCount > 0 && <Badge color="zinc">+{extraBillCount}</Badge>}
                {!hideCost && pay.unallocated > 0 && !isVoided && (
                  <Badge color="amber">
                    {t('payments.advance')} <span dir="ltr">{formatDisplayCurrency(pay.unallocated, currencyPrefix)}</span>
                  </Badge>
                )}
              </span>
            </TableCell>
            {!hideCost && (
              <>
                <TableCell hidden={columns.hidden('cashAmount')} isNumeric title={cashBaseText ? `${cashPrimaryText} (${cashBaseText})` : cashPrimaryText} className="w-36 whitespace-normal text-ui-fg-base [overflow-wrap:anywhere]">
                  <div title={cashPrimaryText}>{cashPrimaryText}</div>
                  {isForeign && <div title={cashBaseText} className="text-xs text-ui-fg-muted">{cashBaseText}</div>}
                </TableCell>
                <TableCell hidden={columns.hidden('wht')} isNumeric title={pay.whtAmount > 0 ? whtText : undefined} className="w-28 whitespace-normal text-ui-fg-muted [overflow-wrap:anywhere]">
                  {whtText}
                </TableCell>
                <TableCell hidden={columns.hidden('totalSettled')} isNumeric title={fxText ? `${settledText} (${fxText})` : settledText} className="w-36 whitespace-normal font-medium text-emerald-700 dark:text-emerald-400 [overflow-wrap:anywhere]">
                  <div title={settledText}>{settledText}</div>
                  {fxGl !== 0 && (
                    <div title={fxText} className={`text-xs ${fxGl > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {fxText}
                    </div>
                  )}
                </TableCell>
              </>
            )}
            <TableActionsCell>
              <div className="inline-flex items-center justify-end gap-1.5">
                {isVoided && columns.hidden('voucherNo') && <StatusBadge status="voided" />}
                <RowActionMenu
                  groups={[
                    [!hideCost && {
                      label: t('actions.paymentPdf'), icon: <FileText />, onClick: () => onOpenPdf({
                        title: t('payments.pdfTitle', { number: pay.voucherNo }), url: `/api/purchases/payments/${encodeURIComponent(pay.id)}/pdf`,
                        filename: pay.voucherNo, supportsThermal: true, documentType: 'VP', sharePhone: sup?.phone ?? undefined,
                        summary: t('payments.summary', { number: pay.voucherNo, supplier: pay.supplierName, settled: formatDisplayCurrency(pay.totalSettled, currencyPrefix) }),
                      }),
                    }],
                    [canVoid && !isVoided && {
                      label: t('common:actions.void'), icon: <Ban />, danger: true, onClick: () => onOpenVoid({
                        title: t('payments.voidTitle', { number: pay.voucherNo }), endpoint: `/api/purchases/payments/${encodeURIComponent(pay.id)}/void`,
                        voucherNo: pay.voucherNo, defaultDate: today,
                      }),
                    }],
                  ]}
                />
              </div>
            </TableActionsCell>
          </TableRow>
        );
      })}
    </PurchaseRegisterTable>
  );
}
