import { Ban, FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCurrency, formatDisplayCurrency } from '../../app/format-currency';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { Badge } from '../../components/ui/badge';
import { DateText } from '../../components/ui/date-text';
import type { SortDir } from '../../components/ui/sortable-header';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import type { VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import { useRegisterColumns } from '../views/register-columns';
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
  flush?: boolean;
  payments: PurchasesOverviewDto['payments'];
  supById: Map<string, PurchasesOverviewDto['suppliers'][number]>;
  currencyPrefix: string;
  today: string;
  hideCost?: boolean;
  canVoid?: boolean;
  sortBy?: string;
  sortDir?: SortDir;
  onSort?: (key: string) => void;
  onOpenPdf: (target: PurchasePdfTarget) => void;
  onOpenVoid: (target: VoidDocumentTarget) => void;
}

export function PurchasePaymentsTable({
  flush = false,
  payments,
  supById,
  currencyPrefix,
  today,
  hideCost = false,
  canVoid = true,
  sortBy,
  sortDir = 'desc',
  onSort,
  onOpenPdf,
  onOpenVoid,
}: PurchasePaymentsTableProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const columns = useRegisterColumns('purchase-payments', { sortBy, sortDir, onSort, hideCost });

  return (
    <div className={flush ? 'divide-y divide-[var(--ui-border-base)]' : 'space-y-2'}>
      {flush ? <div className="px-4 py-2 sm:px-6">{columns.editor}</div> : columns.editor}
      <TableContainer flush={flush}>
        <table style={columns.style} className={`w-full text-start ${columns.wrap}`}>
          {columns.widths}
          <thead>
            <tr>
              {columns.headers}
              <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />
            </tr>
          </thead>
          <tbody>
            {payments.length === 0 ? (
              <tr>
                <td colSpan={columns.span} className="px-4 py-10 text-center text-[13px] text-[var(--ui-fg-muted)]">
                  {t('payments.empty')}
                </td>
              </tr>
            ) : (
              payments.map((pay) => {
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
                const subNote = pay.notes || pay.reference;
                const menuItems: ActionMenuItem[] = [];

                if (canVoid && !isVoided) {
                  menuItems.push({
                    label: t('common:actions.void'),
                    icon: <Ban />,
                    danger: true,
                    onClick: () => onOpenVoid({
                      title: t('payments.voidTitle', { number: pay.voucherNo }),
                      endpoint: `/api/purchases/payments/${encodeURIComponent(pay.id)}/void`,
                      voucherNo: pay.voucherNo,
                      defaultDate: today,
                    }),
                  });
                }

                return (
                  <tr key={pay.id} data-voided={isVoided ? 'true' : undefined} className={isVoided ? 'opacity-65 [&_td:not(:last-child)]:line-through' : undefined}>
                    <td hidden={columns.hidden('voucherNo')} className="px-3.5 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className={`font-mono-num truncate font-medium ${isVoided ? 'line-through text-[var(--ui-fg-muted)]' : 'text-[var(--ui-fg-base)]'}`} title={pay.voucherNo}>{pay.voucherNo}</span>
                        {isForeign && <Badge color="sky">{pay.currencyCode}</Badge>}
                        {isVoided && <StatusBadge status="voided" />}
                      </div>
                      {subNote && (
                        <p className="truncate text-xs text-[var(--ui-fg-muted)]" title={subNote}>{subNote}</p>
                      )}
                    </td>
                    <td hidden={columns.hidden('supplier')} className="truncate px-3.5 py-2 font-medium text-[var(--ui-fg-base)]" title={pay.supplierName}>
                      {pay.supplierName}
                    </td>
                    <td hidden={columns.hidden('date')} className="font-mono-num whitespace-nowrap px-3.5 py-2 text-[var(--ui-fg-muted)]">
                      <DateText value={pay.paymentDate} />
                    </td>
                    {!hideCost && (
                      <>
                        <td hidden={columns.hidden('cashAmount')} title={cashBaseText ? `${cashPrimaryText} (${cashBaseText})` : cashPrimaryText} className="font-mono-num px-3.5 py-2 text-end text-[var(--ui-fg-base)] [overflow-wrap:anywhere]">
                          <div title={cashPrimaryText}>{cashPrimaryText}</div>
                          {isForeign && <div title={cashBaseText} className="text-[11px] text-[var(--ui-fg-muted)]">{cashBaseText}</div>}
                        </td>
                        <td hidden={columns.hidden('wht')} title={pay.whtAmount > 0 ? whtText : undefined} className="font-mono-num px-3.5 py-2 text-end text-[var(--ui-fg-muted)] [overflow-wrap:anywhere]">
                          {whtText}
                        </td>
                        <td hidden={columns.hidden('totalSettled')} title={fxText ? `${settledText} (${fxText})` : settledText} className="font-mono-num px-3.5 py-2 text-end font-medium text-emerald-700 dark:text-emerald-400 [overflow-wrap:anywhere]">
                          <div title={settledText}>{settledText}</div>
                          {fxGl !== 0 && (
                            <div title={fxText} className={`text-[11px] font-normal ${fxGl > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                              {fxText}
                            </div>
                          )}
                        </td>
                      </>
                    )}
                    <td className="whitespace-nowrap px-3.5 py-2 text-end">
                      <div className="inline-flex items-center justify-end gap-1">
                        {isVoided && columns.hidden('voucherNo') && <StatusBadge status="voided" />}
                        {!hideCost && (
                          <button
                            type="button"
                            aria-label={t('actions.paymentPdf')}
                            title={t('actions.paymentPdf')}
                            onClick={() => onOpenPdf({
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
                            })}
                            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]"
                          >
                            <FileText className="size-3.5" />
                          </button>
                        )}
                        <ActionMenu variant="icon" ariaLabel={`${t('common:fields.actions')} ${pay.voucherNo}`} items={menuItems} />
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </TableContainer>
    </div>
  );
}
