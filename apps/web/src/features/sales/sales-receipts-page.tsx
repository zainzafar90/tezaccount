import { useReviewMode } from '../../app/review-mode';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCurrency, formatDisplayCurrency, isolateLtr } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { NavigateFn } from '../../app/nav-items';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { useRegisterColumns } from '../views/register-columns';
import { VoidDocumentDialog, type VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import { VoucherPdfModal } from '../../components/ui/voucher-pdf-modal';
import { ReceiptAllocateDrawer, type AllocateAdvanceTarget } from './receipt-allocate-drawer';
import { ReceiptRowsButton } from './receipt-rows-dialog';
import { ReceiptRefundDialog, type ReceiptRefundTarget } from './receipt-refund-dialog';
import { SalesReceiptsTable } from './sales-receipts-table';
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
              <ReceiptRowsButton businessUnits={query.data?.businessUnits ?? []} />
              <Button size="sm" variant="primary" onClick={() => onNavigate('record-receipt')}>
                <Plus className="size-3.5" /> {t('invoices.recordReceipt')}
              </Button>
            </>
          )}
        />
        <ContainerSection className="space-y-3">
          <SalesRegisterFilters filters={filters} bankAccounts={query.data?.bankAccounts} />
          {columns.editor}
        </ContainerSection>
        <SalesReceiptsTable
          rows={rows}
          columns={columns}
          currencyPrefix={currencyPrefix}
          review={review}
          onPdf={(r) => setPdfReceipt({ id: r.id, voucherNo: r.voucherNo, customerName: r.customerName, customerPhone: r.customerPhone, totalSettled: r.totalSettled })}
          onApply={(r) => setAllocateTarget({ receiptId: r.id, voucherNo: r.voucherNo, customerName: r.customerName, unallocated: r.unallocated, defaultDate: r.receiptDate })}
          onRefund={(r) => setRefundTarget({ receiptId: r.id, voucherNo: r.voucherNo, customerName: r.customerName, defaultDate: r.receiptDate, suggestedAmount: r.unallocated })}
          onVoid={(r) => setVoidTarget({ title: t('receipts.voidTitle', { voucherNo: r.voucherNo }), endpoint: `/api/sales/receipts/${encodeURIComponent(r.id)}/void`, voucherNo: r.voucherNo, defaultDate: r.receiptDate })}
        />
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
