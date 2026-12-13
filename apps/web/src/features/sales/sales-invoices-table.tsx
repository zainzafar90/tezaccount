import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/ui/badge';
import { ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { Money } from '../../components/ui/money';
import type { SortDir } from '../../components/ui/sortable-header';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import type { VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import { useRegisterColumns } from '../views/register-columns';
import type { PrintTemplateKind } from './invoice-print-modal';
import { SalesInvoiceRowActions } from './sales-invoice-row-actions';
import { SalesRegisterFilters } from './sales-register-filters';
import type { SalesRegisterInvoiceRow } from './sales-register.api';
import type { useSalesRegisterFilters } from './use-sales-register-filters';

const RESTOCK_LABEL_KEYS: Record<'good_stock' | 'quarantine_claim' | 'mixed', ParseKeys<'sales'>> = {
  good_stock: 'invoices.returnRestock.good_stock',
  quarantine_claim: 'invoices.returnRestock.quarantine_claim',
  mixed: 'invoices.returnRestock.mixed',
};

export interface SalesInvoicesTableProps {
  rows: SalesRegisterInvoiceRow[];
  returnsMode: boolean;
  flush?: boolean;
  filters?: ReturnType<typeof useSalesRegisterFilters>;
  sortBy?: string;
  sortDir?: SortDir;
  onSort?: (key: string) => void;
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

export function SalesInvoicesTable({
  rows,
  returnsMode,
  flush = false,
  filters,
  sortBy,
  sortDir = 'desc',
  onSort,
  currencyPrefix,
  defaultTpl,
  onPrint,
  onRecordReceipt,
  onDuplicate,
  onQuickReturn,
  onIssueCredit,
  onOffsetCredit,
  onVoid,
}: SalesInvoicesTableProps) {
  const { t } = useTranslation(['sales', 'common']);
  const columns = useRegisterColumns(returnsMode ? 'sales-returns' : 'sales-invoices', { sortBy, sortDir, onSort });

  return (
    <div className={flush ? 'divide-y divide-[var(--ui-border-base)]' : 'space-y-2'}>
      {filters ? (
        <ContainerSection>
          <SalesRegisterFilters filters={filters} trailing={columns.editor} />
        </ContainerSection>
      ) : (
        columns.editor
      )}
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
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.span} className="px-4 py-10 text-center text-[13px] text-[var(--ui-fg-muted)]">
                  {returnsMode ? t('returnsPage.empty') : t('invoices.empty')}
                </td>
              </tr>
            ) : (
              rows.map((inv) => {
                const displayStatus = inv.status !== 'voided' && inv.balanceDue <= 0 ? 'settled' : inv.status;
                const docNote = inv.reference ? `${t('invoices.columns.docNo')}: ${inv.reference}` : inv.notes;

                const isVoided = inv.status === 'voided';

                return (
                  <tr key={inv.id} data-voided={isVoided ? 'true' : undefined} className={isVoided ? 'opacity-65 [&_td:not(:last-child)]:line-through' : undefined}>
                    <td hidden={columns.hidden('date')} className="px-3.5 py-2">
                      <div className="flex items-center gap-1.5">
                        <Badge color={inv.docType === 'SC' ? 'amber' : 'zinc'}>
                          {inv.docType === 'SC' ? t('print.creditNote') : t('print.invoice')}
                        </Badge>
                        <span className={`font-mono-num truncate font-medium ${isVoided ? 'line-through text-[var(--ui-fg-muted)]' : 'text-[var(--ui-fg-base)]'}`} title={inv.invoiceNumber}>{inv.invoiceNumber}</span>
                      </div>
                      <p className="truncate text-xs text-[var(--ui-fg-muted)]" title={docNote ? `${inv.invoiceDate} · ${docNote}` : undefined}>
                        <DateText value={inv.invoiceDate} /> · {t('invoices.due')} <DateText value={inv.dueDate} />
                        {docNote ? ` · ${docNote}` : ''}
                      </p>
                    </td>
                    <td hidden={columns.hidden('customer')} className="px-3.5 py-2">
                      <p className="truncate font-medium text-[var(--ui-fg-base)]" title={inv.customerName}>{inv.customerName}</p>
                      <div className="flex items-center gap-1.5 text-xs text-[var(--ui-fg-muted)]">
                        <span className="truncate">{inv.customerAccountNo} · {inv.divisions.join(', ') || t('common:status.general')}</span>
                        {inv.docType === 'SC' && inv.restockType && (
                          <Badge color={inv.restockType === 'quarantine_claim' ? 'amber' : 'emerald'}>
                            {t(RESTOCK_LABEL_KEYS[inv.restockType])}
                          </Badge>
                        )}
                      </div>
                      {inv.docType === 'SC' && inv.returnItems && inv.returnItems.length > 0 && (
                        <p
                          className="truncate text-xs text-[var(--ui-fg-muted)]"
                          title={inv.returnItems.map((item) => `${item.productCode} · ${item.productName} ×${item.qty}`).join('\n')}
                        >
                          {inv.returnItems[0]?.productName} ×{inv.returnItems[0]?.qty}
                          {inv.returnItems.length > 1 ? ` (+${inv.returnItems.length - 1})` : ''}
                        </p>
                      )}
                    </td>
                    <td hidden={columns.hidden('total')} className="px-3.5 py-2 text-end">
                      <Money amount={inv.total} prefix={currencyPrefix} className="font-medium text-[var(--ui-fg-base)]" />
                    </td>
                    <td hidden={columns.hidden('balanceDue')} className="px-3.5 py-2 text-end">
                      <Money amount={inv.balanceDue} prefix={currencyPrefix} mode="signed" />
                    </td>
                    <td hidden={columns.hidden('status')} className="px-3.5 py-2">
                      <div className="flex flex-wrap items-center gap-1">
                        <StatusBadge status={displayStatus} />
                        {inv.daysPastDue === 0 && <Badge color="amber">{t('invoices.dueToday')}</Badge>}
                        {inv.daysPastDue !== null && inv.daysPastDue !== undefined && inv.daysPastDue > 0 && (
                          <Badge color="rose">{t('invoices.overdueDays', { count: inv.daysPastDue })}</Badge>
                        )}
                      </div>
                    </td>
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
