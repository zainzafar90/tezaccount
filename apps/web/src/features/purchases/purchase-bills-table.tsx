import { Ban, FileSpreadsheet, FileText, PackageCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { Badge } from '../../components/ui/badge';
import { DateText } from '../../components/ui/date-text';
import type { SortDir } from '../../components/ui/sortable-header';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import type { VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import { useRegisterColumns } from '../views/register-columns';
import type { PurchasePdfTarget } from './purchase-payments-table';
import type { PurchasesOverviewDto } from './purchases.types';

export interface PurchaseBillsTableProps {
  flush?: boolean;
  bills: PurchasesOverviewDto['bills'];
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

export function PurchaseBillsTable({
  flush = false,
  bills,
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
}: PurchaseBillsTableProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const columns = useRegisterColumns('supplier-bills', { sortBy, sortDir, onSort, hideCost });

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
            {bills.length === 0 ? (
              <tr>
                <td colSpan={columns.span} className="px-4 py-10 text-center text-[13px] text-[var(--ui-fg-muted)]">
                  {t('bills.empty')}
                </td>
              </tr>
            ) : (
              bills.map((bill) => {
                const sup = supById.get(bill.supplierId);
                const isForeign = Boolean(bill.currencyCode && bill.currencyCode !== 'PKR');
                const billPrefix = isForeign ? (bill.currencyCode ?? currencyPrefix) : currencyPrefix;
                const displayTotal = isForeign ? (bill.totalTxn ?? bill.total) : bill.total;
                const displayDue = isForeign ? (bill.balanceDueTxn ?? bill.balanceDue) : bill.balanceDue;
                const totalText = formatDisplayCurrency(displayTotal, billPrefix);
                const totalBaseText = isForeign ? formatDisplayCurrency(bill.total, currencyPrefix) : '';
                const dueText = formatDisplayCurrency(displayDue, billPrefix);
                const dueBaseText = isForeign && bill.balanceDue > 0 ? formatDisplayCurrency(bill.balanceDue, currencyPrefix) : '';
                const receiptTitle = t('goods.billReceipt', { number: bill.billNumber });
                const subNote = bill.shipmentRef || bill.reference || bill.notes;
                const menuItems: ActionMenuItem[] = [];

                if (bill.canPrintGoodsReceipt) {
                  menuItems.push({
                    label: t('goods.receipt'),
                    icon: <PackageCheck />,
                    onClick: () => onOpenPdf({
                      title: receiptTitle,
                      url: `/api/purchases/bills/${encodeURIComponent(bill.id)}/goods-receipt/pdf`,
                      filename: `GRNVI-${bill.billNumber}`,
                      documentType: 'GRNVI',
                      supportsThermal: false,
                    }),
                  });
                }

                if (!hideCost) {
                  menuItems.push({
                    label: t('actions.statement'),
                    icon: <FileSpreadsheet />,
                    onClick: () => onOpenPdf({
                      title: t('bills.statementTitle', { supplier: bill.supplierName }),
                      url: `/api/purchases/suppliers/${encodeURIComponent(bill.supplierId)}/statement/pdf`,
                      filename: `${sup?.accountNumber ?? 'supplier'}-statement`,
                      supportsThermal: false,
                      sharePhone: sup?.phone ?? undefined,
                    }),
                  });
                }

                if (canVoid && bill.docType === 'VI' && bill.status === 'approved' && bill.paid === 0) {
                  menuItems.push({
                    label: t('common:actions.void'),
                    icon: <Ban />,
                    danger: true,
                    separatorBefore: menuItems.length > 0,
                    onClick: () => onOpenVoid({
                      title: t('bills.voidTitle', { number: bill.billNumber }),
                      endpoint: `/api/purchases/bills/${encodeURIComponent(bill.id)}/void`,
                      voucherNo: bill.billNumber,
                      defaultDate: today,
                    }),
                  });
                }

                const isVoided = bill.status === 'voided';

                return (
                  <tr key={bill.id} data-voided={isVoided ? 'true' : undefined} className={isVoided ? 'opacity-65 [&_td:not(:last-child)]:line-through' : undefined}>
                    <td hidden={columns.hidden('number')} className="px-3.5 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className={`font-mono-num truncate font-medium ${isVoided ? 'line-through text-[var(--ui-fg-muted)]' : 'text-[var(--ui-fg-base)]'}`} title={bill.billNumber}>{bill.billNumber}</span>
                        {isForeign && <Badge color="sky">{bill.currencyCode}</Badge>}
                      </div>
                      {subNote && (
                        <p className="truncate text-xs text-[var(--ui-fg-muted)]" title={subNote}>{subNote}</p>
                      )}
                    </td>
                    <td hidden={columns.hidden('supplier')} className="truncate px-3.5 py-2 font-medium text-[var(--ui-fg-base)]" title={bill.supplierName}>
                      {bill.supplierName}
                    </td>
                    <td hidden={columns.hidden('date')} className="font-mono-num whitespace-nowrap px-3.5 py-2 text-[var(--ui-fg-muted)]">
                      <DateText value={bill.billDate} />
                    </td>
                    {!hideCost && (
                      <>
                        <td hidden={columns.hidden('total')} title={totalBaseText ? `${totalText} (${totalBaseText})` : totalText} className="font-mono-num px-3.5 py-2 text-end text-[var(--ui-fg-base)] [overflow-wrap:anywhere]">
                          <div title={totalText}>{totalText}</div>
                          {isForeign && <div title={totalBaseText} className="text-[11px] text-[var(--ui-fg-muted)]">{totalBaseText}</div>}
                        </td>
                        <td hidden={columns.hidden('balanceDue')} title={dueBaseText ? `${dueText} (${dueBaseText})` : dueText} className={`font-mono-num px-3.5 py-2 text-end font-medium [overflow-wrap:anywhere] ${displayDue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-[var(--ui-fg-muted)]'}`}>
                          <div title={dueText}>{dueText}</div>
                          {dueBaseText && <div title={dueBaseText} className="text-[11px] font-normal text-[var(--ui-fg-muted)]">{dueBaseText}</div>}
                        </td>
                      </>
                    )}
                    <td hidden={columns.hidden('status')} className="whitespace-nowrap px-3.5 py-2"><StatusBadge status={bill.status} /></td>
                    <td className="whitespace-nowrap px-3.5 py-2 text-end">
                      <div className="inline-flex items-center justify-end gap-1">
                        {isVoided && columns.hidden('number') && columns.hidden('status') && <StatusBadge status="voided" />}
                        {!hideCost && (
                          <button
                            type="button"
                            aria-label={t('actions.pdf')}
                            title={t('actions.pdf')}
                            onClick={() => onOpenPdf({
                              title: t('bills.pdfTitle', { number: bill.billNumber }),
                              url: `/api/purchases/bills/${encodeURIComponent(bill.id)}/pdf`,
                              filename: bill.billNumber,
                              documentType: bill.docType === 'VC' ? 'VC' : 'VI',
                              supportsThermal: true,
                              sharePhone: sup?.phone ?? undefined,
                              summary: t('bills.summary', {
                                number: bill.billNumber,
                                supplier: bill.supplierName,
                                total: formatDisplayCurrency(bill.total, currencyPrefix),
                                due: formatDisplayCurrency(bill.balanceDue, currencyPrefix),
                              }),
                            })}
                            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]"
                          >
                            <FileText className="size-3.5" />
                          </button>
                        )}
                        <ActionMenu variant="icon" ariaLabel={`${t('common:fields.actions')} ${bill.billNumber}`} items={menuItems} />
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
