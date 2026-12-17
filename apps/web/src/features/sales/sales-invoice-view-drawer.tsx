import { Copy, Printer, Receipt, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useReviewMode } from '../../app/review-mode';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { DateText } from '../../components/ui/date-text';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { StatusBadge } from '../../components/ui/status-badge';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { useSalesInvoiceDetail } from './sales-register.queries';

export interface SalesInvoiceViewDrawerProps {
  invoiceId: string | null;
  currencyPrefix: string;
  onClose: () => void;
  onPrint: (invoiceId: string) => void;
  onDuplicate: (invoiceId: string) => void;
  onRecordReceipt: (customerId: string, invoiceId: string) => void;
  onQuickReturn: (customerId: string, invoiceId: string) => void;
}

export function SalesInvoiceViewDrawer({
  invoiceId, currencyPrefix, onClose, onPrint, onDuplicate, onRecordReceipt, onQuickReturn,
}: SalesInvoiceViewDrawerProps) {
  const { t } = useTranslation(['sales', 'common']);
  const review = useReviewMode();
  const query = useSalesInvoiceDetail(invoiceId);
  const data = query.data;
  const inv = data?.invoice;
  const isInvoice = inv?.docType === 'SI';
  const canPay = Boolean(!review && inv && isInvoice && inv.status !== 'voided' && inv.status !== 'draft' && inv.balanceDue > 0);
  const canReturn = Boolean(!review && inv && isInvoice && inv.status !== 'voided' && inv.status !== 'draft');
  const displayStatus = inv && inv.status !== 'voided' && inv.balanceDue <= 0 ? 'settled' : (inv?.status ?? 'draft');
  const money = (v: number) => formatDisplayCurrency(v, currencyPrefix);

  return (
    <SheetDialog
      isOpen={Boolean(invoiceId)}
      onClose={onClose}
      size="xl"
      title={inv ? `${isInvoice ? t('print.invoice') : t('print.creditNote')} ${inv.invoiceNumber}` : t('viewDrawer.title')}
      subtitle={data ? `${data.customer.name} · ${data.customer.accountNumber}` : undefined}
    >
      {query.isPending && <p className="py-8 text-center text-sm text-ui-fg-muted">{t('invoices.loading')}</p>}
      {query.isError && <QueryErrorState title={t('invoices.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />}

      {data && inv && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ui-border-base bg-ui-bg-subtle px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={displayStatus} />
              <span className="font-mono-num text-ui-fg-base"><DateText value={inv.invoiceDate} /></span>
              <span className="text-ui-fg-muted">{t('invoices.due')} <DateText value={inv.dueDate} /></span>
              {inv.priceListName && <Badge color="sky">{inv.priceListName}</Badge>}
              {inv.fbrInvoiceNumber && <Badge color="emerald">FBR {inv.fbrInvoiceNumber}</Badge>}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button type="button" size="xs" variant="outline" onClick={() => onPrint(inv.id)}>
                <Printer className="size-3.5" /> {t('common:actions.print')}
              </Button>
              {!review && isInvoice && (
                <Button type="button" size="xs" variant="outline" onClick={() => {
                  onClose();
                  onDuplicate(inv.id);
                }}>
                  <Copy className="size-3.5" /> {t('rowActions.duplicate')}
                </Button>
              )}
              {canReturn && (
                <Button type="button" size="xs" variant="outline" onClick={() => {
                  onClose();
                  onQuickReturn(data.customer.id, inv.id);
                }}>
                  <RotateCcw className="size-3.5" /> {t('invoices.returnClaim')}
                </Button>
              )}
              {canPay && (
                <Button type="button" size="xs" variant="primary" onClick={() => {
                  onClose();
                  onRecordReceipt(data.customer.id, inv.id);
                }}>
                  <Receipt className="size-3.5" /> {t('invoices.payAction')}
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <p className="text-xs text-ui-fg-muted">{t('viewDrawer.total')}</p>
              <p className="mt-1 font-mono-num text-sm font-bold text-ui-fg-base">{money(inv.total)}</p>
            </div>
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <p className="text-xs text-ui-fg-muted">{t('viewDrawer.paid')}</p>
              <p className="mt-1 font-mono-num text-sm font-semibold text-emerald-700 dark:text-emerald-400">{money(inv.paid)}</p>
            </div>
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <p className="text-xs text-ui-fg-muted">{t('viewDrawer.credited')}</p>
              <p className="mt-1 font-mono-num text-sm font-semibold text-ui-fg-base">{money(inv.credited)}</p>
            </div>
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <p className="text-xs text-ui-fg-muted">{t('viewDrawer.balanceDue')}</p>
              <p className={`mt-1 font-mono-num text-sm font-bold ${inv.balanceDue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-ui-fg-muted'}`}>{money(inv.balanceDue)}</p>
            </div>
          </div>

          {(inv.reference || inv.notes || data.customer.phone) && (
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle px-3 py-2 text-xs text-ui-fg-subtle">
              {[data.customer.phone, inv.reference, inv.notes].filter(Boolean).join(' · ')}
            </div>
          )}

          <div className="max-h-[42vh] overflow-auto rounded-lg border border-ui-border-base">
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell>{t('viewDrawer.product')}</TableHeaderCell>
                  <TableHeaderCell>{t('viewDrawer.division')}</TableHeaderCell>
                  <TableHeaderCell align="end">{t('viewDrawer.qty')}</TableHeaderCell>
                  <TableHeaderCell align="end">{t('viewDrawer.rate')}</TableHeaderCell>
                  <TableHeaderCell align="end">{t('viewDrawer.lineTotal')}</TableHeaderCell>
                </tr>
              </TableHead>
              <TableBody>
                {data.lines.length === 0 && <TableEmptyRow colSpan={5}>{t('viewDrawer.noLines')}</TableEmptyRow>}
                {data.lines.map((line) => (
                  <TableRow key={line.id}>
                    <TableCell>
                      <p className="font-mono-num text-xs text-ui-fg-muted">{line.productCode}</p>
                      <p className="font-medium text-ui-fg-base">{line.productName}</p>
                      {(line.lotCode || line.serialNumber) && (
                        <p className="font-mono-num text-[11px] text-ui-fg-muted">{[line.lotCode, line.serialNumber].filter(Boolean).join(' · ')}</p>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-ui-fg-subtle">{line.unitName || '—'}</TableCell>
                    <TableCell isNumeric className="font-mono-num text-ui-fg-base">{line.qty}</TableCell>
                    <TableCell isNumeric className="font-mono-num text-ui-fg-subtle">{money(line.unitPrice)}</TableCell>
                    <TableCell isNumeric className="font-mono-num font-medium text-ui-fg-base">{money(line.lineTotal)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {data.slices.length > 1 && (
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <p className="mb-2 text-xs font-semibold text-ui-fg-base">{t('viewDrawer.divisionsHeading')}</p>
              <div className="flex flex-wrap gap-2">
                {data.slices.map((slice, idx) => (
                  <Badge key={`${slice.unitName}-${idx}`} color="zinc" className="font-mono-num">
                    {slice.unitName}: {money(slice.remaining)} / {money(slice.original)}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {!data.hideCostAndMargin && data.journalLines.length > 0 && (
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
                        <TableCell isNumeric className="font-mono-num text-xs">{jl.debit > 0 ? money(jl.debit) : '—'}</TableCell>
                        <TableCell isNumeric className="font-mono-num text-xs">{jl.credit > 0 ? money(jl.credit) : '—'}</TableCell>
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
