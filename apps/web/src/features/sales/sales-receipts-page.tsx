import { useReviewMode } from '../../app/review-mode';
import { useState } from 'react';
import { Ban, CheckCircle2, FileText, Plus, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCurrency, formatDisplayCurrency, isolateLtr } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { NavigateFn } from '../../app/nav-items';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { Money } from '../../components/ui/money';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import { VoidDocumentDialog, type VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import { VoucherPdfModal } from '../../components/ui/voucher-pdf-modal';
import { useRegisterColumns } from '../views/register-columns';
import { ReceiptAllocateDrawer, type AllocateAdvanceTarget } from './receipt-allocate-drawer';
import { ReceiptRowsButton } from './receipt-rows-dialog';
import { ReceiptRefundDialog, type ReceiptRefundTarget } from './receipt-refund-dialog';
import { paymentModeKey } from './sales-payment-modes';
import { SalesRegisterFilters } from './sales-register-filters';
import { useSalesRegisterFilters } from './use-sales-register-filters';
import { useSalesReceipts } from './sales-register.queries';

export interface SalesReceiptsPageProps {
  onNavigate: NavigateFn;
}

export function SalesReceiptsPage({ onNavigate }: SalesReceiptsPageProps) {
  const { currencyPrefix } = useLocale();
  const review = useReviewMode();
  const { t } = useTranslation(['sales', 'common']);
  const filters = useSalesRegisterFilters('receipts');
  const { sortBy, sortDir, handleSort, page, pageSize, setPage } = filters;
  const query = useSalesReceipts(filters.params);
  const columns = useRegisterColumns('sales-receipts', { sortBy, sortDir, onSort: handleSort });
  const [pdfReceipt, setPdfReceipt] = useState<{ id: string; voucherNo: string; customerName: string; customerPhone?: string; totalSettled: number } | null>(null);
  const [voidTarget, setVoidTarget] = useState<VoidDocumentTarget | null>(null);
  const [refundTarget, setRefundTarget] = useState<ReceiptRefundTarget | null>(null);
  const [allocateTarget, setAllocateTarget] = useState<AllocateAdvanceTarget | null>(null);

  if (query.isError && !query.data) {
    return <QueryErrorState title={t('receipts.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />;
  }

  if (query.isPending && !query.data) {
    return <PageSkeleton variant="table" label={t('receipts.loading')} />;
  }

  const rows = query.data?.receipts ?? [];
  const totalReceipts = query.data?.totalReceipts ?? rows.length;

  return (
    <div className="space-y-4">
      <Container>
        <ContainerHeader
          level="h1"
          title={t('receipts.title')}
          subtitle={t('receipts.subtitle', { count: totalReceipts, total: totalReceipts.toLocaleString(), collected: isolateLtr(formatDisplayCurrency(query.data?.totalCollected ?? 0, currencyPrefix)) })}
          actions={!review && (
            <>
              <ReceiptRowsButton />
              <Button size="sm" variant="primary" onClick={() => onNavigate('record-receipt')}>
                <Plus className="size-3.5" /> {t('invoices.recordReceipt')}
              </Button>
            </>
          )}
        />

        <ContainerSection>
          <SalesRegisterFilters filters={filters} bankAccounts={query.data?.bankAccounts} trailing={columns.editor} />
        </ContainerSection>

        <TableContainer flush>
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
                  {t('receipts.empty')}
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const isVoided = r.status === 'voided';
                const modeKey = paymentModeKey(r.paymentMode);
                const visibleInvs = r.allocatedInvoices.slice(0, 2);
                const extraInvCount = Math.max(0, r.allocatedInvoices.length - 2);
                const subMeta = r.reference ? `${t('invoices.columns.docNo')} ${r.reference}` : r.notes;
                const menuItems: ActionMenuItem[] = [];

                if (!review && !isVoided && r.unallocated > 0) {
                  menuItems.push(
                    {
                      label: t('receipts.apply'),
                      icon: <CheckCircle2 />,
                      onClick: () => setAllocateTarget({ receiptId: r.id, voucherNo: r.voucherNo, customerName: r.customerName, unallocated: r.unallocated, defaultDate: r.receiptDate }),
                    },
                    {
                      label: t('receipts.refund'),
                      icon: <RotateCcw />,
                      onClick: () => setRefundTarget({ receiptId: r.id, voucherNo: r.voucherNo, customerName: r.customerName, defaultDate: r.receiptDate, suggestedAmount: r.unallocated }),
                    }
                  );
                }

                if (!review && !isVoided) {
                  menuItems.push({
                    label: t('common:actions.void'),
                    icon: <Ban />,
                    danger: true,
                    separatorBefore: menuItems.length > 0,
                    onClick: () => setVoidTarget({ title: t('receipts.voidTitle', { voucherNo: r.voucherNo }), endpoint: `/api/sales/receipts/${encodeURIComponent(r.id)}/void`, voucherNo: r.voucherNo, defaultDate: r.receiptDate }),
                  });
                }

                return (
                  <tr key={r.id} data-voided={isVoided ? 'true' : undefined} className={isVoided ? 'opacity-65 [&_td:not(:last-child)]:line-through' : undefined}>
                    <td hidden={columns.hidden('date')} className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className={`font-mono-num truncate font-medium ${isVoided ? 'line-through text-[var(--ui-fg-muted)]' : 'text-[var(--ui-fg-base)]'}`} title={r.voucherNo}>{r.voucherNo}</span>
                        {isVoided && <StatusBadge status="voided" />}
                      </div>
                      <p className="truncate text-xs text-[var(--ui-fg-muted)]" title={subMeta ? `${r.receiptDate} · ${subMeta}` : undefined}>
                        <DateText value={r.receiptDate} />
                        {subMeta ? ` · ${subMeta}` : ''}
                      </p>
                    </td>
                    <td hidden={columns.hidden('customer')} className="px-3 py-2">
                      <p className="truncate font-medium text-[var(--ui-fg-base)]" title={r.customerName}>{r.customerName}</p>
                      <p className="font-mono-num truncate text-xs text-[var(--ui-fg-muted)]">{r.customerAccountNo}</p>
                    </td>
                    <td hidden={columns.hidden('paymentMode')} className="px-3 py-2">
                      <p className="truncate text-[var(--ui-fg-base)]" title={r.bankName}>{r.bankName}</p>
                      <div className="mt-0.5">
                        <Badge color="zinc">{modeKey ? t(modeKey) : r.paymentMode.replace('_', ' ')}</Badge>
                      </div>
                    </td>
                    <td hidden={columns.hidden('invoices')} title={r.allocatedInvoices.join(', ')} className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num truncate text-[var(--ui-fg-subtle)]">
                          {visibleInvs.length > 0 ? visibleInvs.join(', ') : t('receipts.advanceCredit')}
                        </span>
                        {extraInvCount > 0 && <Badge color="zinc">+{extraInvCount}</Badge>}
                        {r.unallocated > 0 && !isVoided && (
                          <Badge color="amber">{t('receipts.advance')} <span dir="ltr">{formatDisplayCurrency(r.unallocated, currencyPrefix)}</span></Badge>
                        )}
                      </div>
                    </td>
                    <td hidden={columns.hidden('cashAmount')} className="px-3 py-2 text-end">
                      <Money amount={r.cashAmount} prefix={currencyPrefix} className="font-medium text-[var(--ui-fg-base)]" />
                    </td>
                    <td hidden={columns.hidden('whtAmount')} title={r.whtAmount > 0 ? formatCurrency(r.whtAmount, '') : undefined} className="font-mono-num px-3.5 py-2 text-end text-[var(--ui-fg-muted)] [overflow-wrap:anywhere]">
                      {r.whtAmount > 0 ? formatCurrency(r.whtAmount, '') : '—'}
                    </td>
                    <td hidden={columns.hidden('totalSettled')} className="px-3.5 py-2 text-end">
                      <Money amount={r.totalSettled} prefix={currencyPrefix} mode="signed" />
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2 text-end">
                      <div className="inline-flex items-center justify-end gap-1">
                        {isVoided && columns.hidden('date') && <StatusBadge status="voided" />}
                        <button
                          type="button"
                          aria-label={t('receipts.pdf')}
                          title={t('receipts.pdf')}
                          onClick={() => setPdfReceipt({ id: r.id, voucherNo: r.voucherNo, customerName: r.customerName, customerPhone: r.customerPhone, totalSettled: r.totalSettled })}
                          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]"
                        >
                          <FileText className="size-3.5" />
                        </button>
                        <ActionMenu variant="icon" ariaLabel={`${t('common:fields.actions')} ${r.voucherNo}`} items={menuItems} />
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
            </tbody>
          </table>
        </TableContainer>

        <PaginationBar flush page={page} pageSize={pageSize} total={totalReceipts} onPageChange={setPage} />
      </Container>

      <VoucherPdfModal
        isOpen={Boolean(pdfReceipt)}
        title={pdfReceipt ? t('receipts.pdfTitleWithNo', { voucherNo: pdfReceipt.voucherNo }) : t('receipts.pdfTitle')}
        basePdfUrl={pdfReceipt ? `/api/sales/receipts/${encodeURIComponent(pdfReceipt.id)}/pdf` : null}
        filename={pdfReceipt?.voucherNo ?? 'customer-receipt'}
        documentType="SR"
        sharePhone={pdfReceipt?.customerPhone}
        shareSummary={pdfReceipt ? t('receipts.shareSummary', { voucherNo: pdfReceipt.voucherNo, customer: pdfReceipt.customerName, settled: formatCurrency(pdfReceipt.totalSettled, currencyPrefix) }) : undefined}
        onClose={() => setPdfReceipt(null)}
      />
      <ReceiptAllocateDrawer key={allocateTarget?.receiptId ?? 'alloc'} target={allocateTarget} currencyPrefix={currencyPrefix} onClose={() => setAllocateTarget(null)} />
      <VoidDocumentDialog key={voidTarget?.endpoint ?? 'void'} target={voidTarget} onClose={() => setVoidTarget(null)} />
      <ReceiptRefundDialog key={refundTarget?.receiptId ?? 'rsr'} target={refundTarget} onClose={() => setRefundTarget(null)} />
    </div>
  );
}
