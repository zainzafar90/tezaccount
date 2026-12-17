import { Banknote, FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { DateText } from '../../components/ui/date-text';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { StatusBadge } from '../../components/ui/status-badge';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { useSupplierBillDetail } from './purchases.api';
import type { PurchasePdfTarget } from './purchase-payments-table';

export interface SupplierBillViewDrawerProps {
  billId: string | null;
  currencyPrefix: string;
  canPay: boolean;
  onClose: () => void;
  onOpenPdf: (target: PurchasePdfTarget) => void;
  onPaySupplier: (supplierId: string) => void;
}

export function SupplierBillViewDrawer({
  billId, currencyPrefix, canPay, onClose, onOpenPdf, onPaySupplier,
}: SupplierBillViewDrawerProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const query = useSupplierBillDetail(billId);
  const data = query.data;
  const bill = data?.bill;
  const isForeign = Boolean(bill && bill.currencyCode !== 'PKR');
  const docPrefix = isForeign && bill ? bill.currencyCode : currencyPrefix;
  const baseMoney = (v: number) => formatDisplayCurrency(v, currencyPrefix);
  const docMoney = (v: number) => formatDisplayCurrency(v, docPrefix);

  function openBillPdf() {
    if (!bill || !data) {
      return;
    }

    onOpenPdf({
      title: t('bills.pdfTitle', { number: bill.billNumber }),
      url: `/api/purchases/bills/${encodeURIComponent(bill.id)}/pdf`,
      filename: bill.billNumber,
      documentType: bill.docType,
      supportsThermal: true,
      sharePhone: data.supplier.phone || undefined,
      summary: t('bills.summary', {
        number: bill.billNumber, supplier: data.supplier.name,
        total: baseMoney(bill.total), due: baseMoney(bill.balanceDue),
      }),
    });
  }

  return (
    <SheetDialog
      isOpen={Boolean(billId)}
      onClose={onClose}
      size="xl"
      title={bill ? `${bill.docType === 'VC' ? t('viewDrawer.creditTitle') : t('viewDrawer.billTitle')} ${bill.billNumber}` : t('viewDrawer.billTitle')}
      subtitle={data ? `${data.supplier.name} · ${data.supplier.accountNumber}` : undefined}
    >
      {query.isPending && <p className="py-8 text-center text-sm text-ui-fg-muted">{t('page.loading')}</p>}
      {query.isError && <QueryErrorState title={t('page.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />}

      {data && bill && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ui-border-base bg-ui-bg-subtle px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={bill.status} />
              <span className="font-mono-num text-ui-fg-base"><DateText value={bill.billDate} /></span>
              <span className="text-ui-fg-muted">{t('viewDrawer.due')} <DateText value={bill.dueDate} /></span>
              {isForeign && <Badge color="sky">{bill.currencyCode} @ {bill.exchangeRate}</Badge>}
              {bill.shipmentRef && <Badge color="zinc">{bill.shipmentRef}</Badge>}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button type="button" size="xs" variant="outline" onClick={openBillPdf}><FileText className="size-3.5" /> {t('actions.pdf')}</Button>
              {canPay && bill.docType === 'VI' && bill.status !== 'voided' && bill.balanceDue > 0 && (
                <Button type="button" size="xs" variant="primary" onClick={() => {
                  onClose();
                  onPaySupplier(data.supplier.id);
                }}>
                  <Banknote className="size-3.5" /> {t('actions.paySupplier')}
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <p className="text-xs text-ui-fg-muted">{t('viewDrawer.subtotal')}</p>
              <p className="mt-1 font-mono-num text-sm font-semibold text-ui-fg-base">{baseMoney(bill.subtotal)}</p>
            </div>
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <p className="text-xs text-ui-fg-muted">{t('viewDrawer.tax')}</p>
              <p className="mt-1 font-mono-num text-sm font-semibold text-ui-fg-base">{baseMoney(bill.tax)}</p>
            </div>
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <p className="text-xs text-ui-fg-muted">{t('common:fields.total')}</p>
              <p className="mt-1 font-mono-num text-sm font-bold text-ui-fg-base">{isForeign ? docMoney(bill.totalTxn) : baseMoney(bill.total)}</p>
              {isForeign && <p className="font-mono-num text-[11px] text-ui-fg-muted">{baseMoney(bill.total)}</p>}
            </div>
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <p className="text-xs text-ui-fg-muted">{t('bills.columns.balanceDue')}</p>
              <p className={`mt-1 font-mono-num text-sm font-bold ${bill.balanceDue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-ui-fg-muted'}`}>
                {isForeign ? docMoney(bill.balanceDueTxn) : baseMoney(bill.balanceDue)}
              </p>
              <p className="font-mono-num text-[11px] text-ui-fg-muted">{t('viewDrawer.paidLabel', { paid: baseMoney(bill.paid) })}</p>
            </div>
          </div>

          {(bill.reference || bill.notes || data.supplier.phone) && (
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle px-3 py-2 text-xs text-ui-fg-subtle">
              {[data.supplier.phone, bill.reference, bill.notes].filter(Boolean).join(' · ')}
            </div>
          )}

          {data.lines.length > 0 && (
            <div className="max-h-[40vh] overflow-auto rounded-lg border border-ui-border-base">
              <Table>
                <TableHead>
                  <tr>
                    <TableHeaderCell>{t('viewDrawer.product')}</TableHeaderCell>
                    <TableHeaderCell>{t('viewDrawer.lotWarranty')}</TableHeaderCell>
                    <TableHeaderCell align="end">{t('viewDrawer.qty')}</TableHeaderCell>
                    <TableHeaderCell align="end">{t('viewDrawer.unitCost')}</TableHeaderCell>
                    <TableHeaderCell align="end">{t('viewDrawer.amount')}</TableHeaderCell>
                  </tr>
                </TableHead>
                <TableBody>
                  {data.lines.map((line, idx) => (
                    <TableRow key={`${line.productCode}-${line.lotCode}-${idx}`}>
                      <TableCell>
                        <p className="font-mono-num text-xs text-ui-fg-muted">{line.productCode}</p>
                        <p className="font-medium text-ui-fg-base">{line.productName}</p>
                      </TableCell>
                      <TableCell className="font-mono-num text-xs text-ui-fg-muted">
                        {[line.lotCode, line.supplierWarrantyUntil, line.shelfExpiryDate].filter(Boolean).join(' · ') || '—'}
                      </TableCell>
                      <TableCell isNumeric className="font-mono-num text-ui-fg-base">{line.qty}</TableCell>
                      <TableCell isNumeric className="font-mono-num text-ui-fg-subtle">{baseMoney(line.unitCost)}</TableCell>
                      <TableCell isNumeric className="font-mono-num font-medium text-ui-fg-base">{baseMoney(line.lineTotal)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {data.expenseLines.length > 0 && (
            <div className="overflow-auto rounded-lg border border-ui-border-base">
              <Table>
                <TableHead>
                  <tr>
                    <TableHeaderCell>{t('viewDrawer.expenseAccount')}</TableHeaderCell>
                    <TableHeaderCell>{t('viewDrawer.description')}</TableHeaderCell>
                    <TableHeaderCell align="end">{t('viewDrawer.amount')}</TableHeaderCell>
                  </tr>
                </TableHead>
                <TableBody>
                  {data.expenseLines.map((exp, idx) => (
                    <TableRow key={`${exp.accountCode}-${idx}`}>
                      <TableCell className="text-xs"><span className="font-mono-num text-ui-fg-muted">{exp.accountCode}</span> · {exp.accountName}</TableCell>
                      <TableCell className="text-xs text-ui-fg-subtle">{exp.description || '—'}</TableCell>
                      <TableCell isNumeric className="font-mono-num font-medium text-ui-fg-base">{baseMoney(exp.amount + exp.tax)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {data.lines.length === 0 && data.expenseLines.length === 0 && (
            <div className="rounded-lg border border-ui-border-base"><Table><TableBody><TableEmptyRow colSpan={1}>{t('viewDrawer.noLines')}</TableEmptyRow></TableBody></Table></div>
          )}

          {data.journalLines.length > 0 && (
            <details className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <summary className="cursor-pointer text-xs font-semibold text-ui-fg-base">
                {t('viewDrawer.journalHeading', { count: data.journalLines.length })}
              </summary>
              <div className="mt-2 max-h-44 overflow-auto">
                <Table>
                  <TableBody>
                    {data.journalLines.map((jl, idx) => (
                      <TableRow key={`${jl.code}-${idx}`}>
                        <TableCell className="text-xs"><span className="font-mono-num text-ui-fg-muted">{jl.code}</span> · {jl.account}</TableCell>
                        <TableCell isNumeric className="font-mono-num text-xs">{jl.debit > 0 ? baseMoney(jl.debit) : '—'}</TableCell>
                        <TableCell isNumeric className="font-mono-num text-xs">{jl.credit > 0 ? baseMoney(jl.credit) : '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </details>
          )}
        </div>
      )}
    </SheetDialog>
  );
}
