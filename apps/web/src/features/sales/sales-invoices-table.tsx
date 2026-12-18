import { Ban, Copy, Eye, FileMinus, FileText, Printer, Receipt, RotateCcw, Undo2 } from 'lucide-react';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useReviewMode } from '../../app/review-mode';
import { useHoverIntent } from '../../app/use-hover-intent';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { DateText } from '../../components/ui/date-text';
import { Money } from '../../components/ui/money';
import { RowActionMenu, type RowActionGroup } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import { Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableRow } from '../../components/ui/table';
import type { VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import type { useRegisterColumns } from '../views/register-columns';
import type { PrintTemplateKind } from './invoice-print-modal';
import type { SalesRegisterInvoiceRow } from './sales-register.api';
import { usePrefetchInvoiceDetail } from './sales-register.queries';

const RESTOCK_LABEL_KEYS: Record<'good_stock' | 'quarantine_claim' | 'mixed', ParseKeys<'sales'>> = {
  good_stock: 'invoices.returnRestock.good_stock',
  quarantine_claim: 'invoices.returnRestock.quarantine_claim',
  mixed: 'invoices.returnRestock.mixed',
};

const PRINT_OPTIONS: Array<{ labelKey: ParseKeys<'sales'>; tpl: PrintTemplateKind }> = [
  { labelKey: 'rowActions.printMini', tpl: 'mini' },
  { labelKey: 'rowActions.printUrdu', tpl: 'urdu' },
  { labelKey: 'rowActions.printA4', tpl: 'a4_en' },
  { labelKey: 'rowActions.costBreakdown', tpl: 'journal_fifo' },
  { labelKey: 'print.templates.deliveryNote', tpl: 'delivery_note' },
];

export interface SalesInvoicesTableProps {
  rows: SalesRegisterInvoiceRow[];
  columns: ReturnType<typeof useRegisterColumns>;
  emptyLabel: string;
  currencyPrefix: string;
  defaultTpl: PrintTemplateKind;
  onView: (invoiceId: string) => void;
  onPrint: (invoiceId: string, tpl: PrintTemplateKind, manualStyle?: boolean) => void;
  onRecordReceipt: (customerId: string, invoiceId: string) => void;
  onDuplicate: (invoiceId: string) => void;
  onQuickReturn: (customerId: string, invoiceId: string) => void;
  onIssueCredit: (invoiceId: string) => void;
  onOffsetCredit: (inv: SalesRegisterInvoiceRow) => void;
  onVoid: (target: VoidDocumentTarget) => void;
}

function DocumentCell({ inv, onView }: { inv: SalesRegisterInvoiceRow; onView: (invoiceId: string) => void }) {
  const { t } = useTranslation('sales');
  const prefetchHover = useHoverIntent(usePrefetchInvoiceDetail());

  return (
    <>
      <div className="flex items-center gap-1.5">
        <Badge color={inv.docType === 'SC' ? 'amber' : 'zinc'}>{inv.docType === 'SC' ? t('print.creditNote') : t('print.invoice')}</Badge>
        <button
          type="button"
          {...prefetchHover(inv.id)}
          onClick={() => onView(inv.id)}
          className="cursor-pointer font-mono-num font-medium text-ui-fg-base hover:text-ui-fg-interactive hover:underline"
        >
          {inv.invoiceNumber}
        </button>
      </div>
      <p className="mt-0.5 text-xs text-ui-fg-muted">
        <DateText value={inv.invoiceDate} /> · {t('invoices.due')} <DateText value={inv.dueDate} />
      </p>
      {inv.reference && (
        <p className="mt-0.5 max-w-[220px] truncate text-xs text-ui-fg-muted" title={inv.reference}>
          {t('invoices.columns.docNo')}: {inv.reference}
        </p>
      )}
      {inv.notes && <p className="mt-0.5 max-w-[240px] truncate text-xs text-ui-fg-muted" title={inv.notes}>{inv.notes}</p>}
    </>
  );
}

function CustomerCell({ inv }: { inv: SalesRegisterInvoiceRow }) {
  const { t } = useTranslation(['sales', 'common']);
  const items = inv.docType === 'SC' ? inv.returnItems ?? [] : [];
  const [first] = items;

  return (
    <>
      <p className="font-medium text-ui-fg-base">{inv.customerName}</p>
      <p className="mt-0.5 text-xs text-ui-fg-muted">{inv.customerAccountNo} · {inv.divisions.join(', ') || t('common:status.general')}</p>
      {first && (
        <div className="mt-1 flex items-center gap-1 text-xs">
          <span className="max-w-[210px] truncate text-ui-fg-subtle" title={items.map((it) => `${it.qty}× ${it.productName}`).join(', ')}>
            {first.qty}× {first.productName}
            {items.length > 1 && ` (+${items.length - 1})`}
          </span>
          {inv.restockType && (
            <Badge color={inv.restockType === 'quarantine_claim' ? 'amber' : 'emerald'}>{t(RESTOCK_LABEL_KEYS[inv.restockType])}</Badge>
          )}
        </div>
      )}
    </>
  );
}

function RowActions({ inv, showVoidBadge, props }: { inv: SalesRegisterInvoiceRow; showVoidBadge: boolean; props: SalesInvoicesTableProps }) {
  const review = useReviewMode();
  const { t } = useTranslation(['sales', 'common']);
  const isInvoice = inv.docType === 'SI';
  const canVoid = !review && isInvoice && inv.status === 'approved' && inv.paid === 0 && inv.credited === 0;
  const canRecordReceipt = !review && isInvoice && inv.status !== 'voided' && inv.status !== 'draft' && inv.balanceDue > 0;
  const canIssueCredit = !review && isInvoice && inv.status !== 'voided' && inv.status !== 'draft';
  const canOffsetCredit = !review && inv.docType === 'SC' && inv.status !== 'voided' && inv.total - inv.credited > 0.005;
  const groups: RowActionGroup[] = [
    [
      { label: t('viewDrawer.action'), icon: <Eye />, onClick: () => props.onView(inv.id) },
      { label: t('common:actions.print'), icon: <Printer />, onClick: () => props.onPrint(inv.id, props.defaultTpl) },
    ],
    PRINT_OPTIONS.map((opt) => ({ label: t(opt.labelKey), icon: <FileText />, onClick: () => props.onPrint(inv.id, opt.tpl, true) })),
    [
      !review && isInvoice && { label: t('rowActions.duplicate'), icon: <Copy />, onClick: () => props.onDuplicate(inv.id) },
      canRecordReceipt && { label: t('invoices.recordReceipt'), icon: <Receipt />, onClick: () => props.onRecordReceipt(inv.customerId, inv.id) },
      canIssueCredit && { label: t('invoices.returnClaim'), icon: <RotateCcw />, onClick: () => props.onQuickReturn(inv.customerId, inv.id) },
      canIssueCredit && { label: t('rowActions.issueCredit'), icon: <FileMinus />, onClick: () => props.onIssueCredit(inv.id) },
      canOffsetCredit && { label: t('rowActions.applyCredit'), icon: <Undo2 />, onClick: () => props.onOffsetCredit(inv) },
    ],
    [
      canVoid && {
        label: t('rowActions.voidInvoice'), icon: <Ban />, danger: true,
        onClick: () => props.onVoid({
          title: t('rowActions.voidTitle', { number: inv.invoiceNumber }),
          endpoint: `/api/sales/invoices/${encodeURIComponent(inv.id)}/void`,
          voucherNo: inv.invoiceNumber, defaultDate: inv.invoiceDate,
        }),
      },
    ],
  ];

  return (
    <TableActionsCell className="w-auto whitespace-nowrap">
      <div className="inline-flex items-center justify-end gap-1.5">
        {showVoidBadge && <StatusBadge status="voided" />}
        {canRecordReceipt && (
          <Button type="button" size="xs" variant="outline" onClick={() => props.onRecordReceipt(inv.customerId, inv.id)}>
            {t('invoices.payAction')}
          </Button>
        )}
        <RowActionMenu groups={groups} />
      </div>
    </TableActionsCell>
  );
}

export function SalesInvoicesTable(props: SalesInvoicesTableProps) {
  const { rows, columns, emptyLabel, currencyPrefix } = props;
  const { t } = useTranslation('sales');

  return (
    <Table style={columns.style} className={cn('[&_thead_th:first-child]:ps-6', columns.wrap)}>
      {columns.widths}
      <TableHead>
        <tr>
          {columns.headers}
          <TableActionsHeaderCell className="w-auto" />
        </tr>
      </TableHead>
      <TableBody>
        {rows.length === 0 && <TableEmptyRow colSpan={columns.span}>{emptyLabel}</TableEmptyRow>}
        {rows.map((inv) => {
          const isVoided = inv.status === 'voided';
          const displayStatus = !isVoided && inv.balanceDue <= 0 ? 'settled' : inv.status;

          return (
            <TableRow key={inv.id} data-voided={isVoided ? 'true' : undefined} className={cn(isVoided && 'opacity-65 [&_td:not(:last-child)]:line-through')}>
              <TableCell hidden={columns.hidden('date')}><DocumentCell inv={inv} onView={props.onView} /></TableCell>
              <TableCell hidden={columns.hidden('customer')}><CustomerCell inv={inv} /></TableCell>
              <TableCell hidden={columns.hidden('total')} isNumeric><Money amount={inv.total} prefix={currencyPrefix} className="text-ui-fg-base" /></TableCell>
              <TableCell hidden={columns.hidden('balanceDue')} isNumeric><Money amount={inv.balanceDue} prefix={currencyPrefix} mode="signed" /></TableCell>
              <TableCell hidden={columns.hidden('status')}>
                <div className="flex items-center gap-1.5">
                  <StatusBadge status={displayStatus} />
                  {inv.daysPastDue === 0 && <Badge color="amber">{t('invoices.dueToday')}</Badge>}
                  {inv.daysPastDue !== null && inv.daysPastDue !== undefined && inv.daysPastDue > 0 && (
                    <Badge color="rose">{t('invoices.overdueDays', { count: inv.daysPastDue })}</Badge>
                  )}
                </div>
              </TableCell>
              <RowActions inv={inv} showVoidBadge={isVoided && columns.hidden('status')} props={props} />
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
