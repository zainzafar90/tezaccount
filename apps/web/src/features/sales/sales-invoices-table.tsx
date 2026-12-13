import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/ui/badge';
import { cn } from '../../components/ui/cn';
import { DateText } from '../../components/ui/date-text';
import { Money } from '../../components/ui/money';
import { StatusBadge } from '../../components/ui/status-badge';
import { Table, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableRow } from '../../components/ui/table';
import type { VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import type { useRegisterColumns } from '../views/register-columns';
import type { PrintTemplateKind } from './invoice-print-modal';
import { SalesInvoiceRowActions } from './sales-invoice-row-actions';
import type { SalesRegisterInvoiceRow } from './sales-register.api';

const RESTOCK_LABEL_KEYS: Record<'good_stock' | 'quarantine_claim' | 'mixed', ParseKeys<'sales'>> = {
  good_stock: 'invoices.returnRestock.good_stock',
  quarantine_claim: 'invoices.returnRestock.quarantine_claim',
  mixed: 'invoices.returnRestock.mixed',
};

export interface SalesInvoicesTableProps {
  rows: SalesRegisterInvoiceRow[];
  columns: ReturnType<typeof useRegisterColumns>;
  emptyLabel: string;
  currencyPrefix: string;
  defaultTpl: PrintTemplateKind;
  onPrint: (invoiceId: string, tpl: PrintTemplateKind, manualStyle?: boolean) => void;
  onRecordReceipt: (customerId: string, invoiceId: string) => void;
  onDuplicate: (invoiceId: string) => void;
  onQuickReturn: (customerId: string, invoiceId: string) => void;
  onIssueCredit: (invoiceId: string) => void;
  onOffsetCredit: (inv: SalesRegisterInvoiceRow) => void;
  onVoid: (target: VoidDocumentTarget) => void;
}

function DocumentCell({ inv }: { inv: SalesRegisterInvoiceRow }) {
  const { t } = useTranslation('sales');

  return (
    <>
      <div className="flex items-center gap-1.5">
        <Badge color={inv.docType === 'SC' ? 'amber' : 'zinc'}>{inv.docType === 'SC' ? t('print.creditNote') : t('print.invoice')}</Badge>
        <span className="font-mono-num font-medium text-ui-fg-base">{inv.invoiceNumber}</span>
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

export function SalesInvoicesTable({
  rows, columns, emptyLabel, currencyPrefix, defaultTpl, onPrint, onRecordReceipt, onDuplicate, onQuickReturn, onIssueCredit, onOffsetCredit, onVoid,
}: SalesInvoicesTableProps) {
  const { t } = useTranslation('sales');

  return (
    <Table style={columns.style} className={cn('[&_thead_th:first-child]:ps-6', columns.wrap)}>
      {columns.widths}
      <TableHead>
        <tr>
          {columns.headers}
          <TableActionsHeaderCell />
        </tr>
      </TableHead>
      <TableBody>
        {rows.length === 0 && <TableEmptyRow colSpan={columns.span}>{emptyLabel}</TableEmptyRow>}
        {rows.map((inv) => {
          const isVoided = inv.status === 'voided';
          const displayStatus = !isVoided && inv.balanceDue <= 0 ? 'settled' : inv.status;

          return (
            <TableRow key={inv.id} data-voided={isVoided ? 'true' : undefined} className={cn(isVoided && 'opacity-65 [&_td:not(:last-child)]:line-through')}>
              <TableCell hidden={columns.hidden('date')}><DocumentCell inv={inv} /></TableCell>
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
              <SalesInvoiceRowActions
                invoice={inv}
                defaultTpl={defaultTpl}
                showVoidBadge={isVoided && columns.hidden('status')}
                onPrint={(tpl, manualStyle) => onPrint(inv.id, tpl, manualStyle)}
                onRecordReceipt={() => onRecordReceipt(inv.customerId, inv.id)}
                onDuplicate={() => onDuplicate(inv.id)}
                onQuickReturn={() => onQuickReturn(inv.customerId, inv.id)}
                onIssueCredit={() => onIssueCredit(inv.id)}
                onOffsetCredit={() => onOffsetCredit(inv)}
                onVoid={onVoid}
              />
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
