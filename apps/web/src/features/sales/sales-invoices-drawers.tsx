import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ContainerSection } from '../../components/ui/container';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { TableContainer } from '../../components/ui/table-container';
import { VoidDocumentDialog, type VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import { ReceivePaymentDrawer } from '../khata/receive-payment-drawer';
import { BatchInvoiceDrawer } from './batch-invoice-drawer';
import { InvoicePrintModal, type PrintTemplateKind } from './invoice-print-modal';
import { QuickReturnDrawer } from './quick-return/quick-return-drawer';
import { CreditOffsetDrawer, type CreditOffsetTarget } from './receipt-allocate-drawer';
import { SalesCreditDrawer } from './sales-credit-drawer';
import { SalesInvoiceViewDrawer } from './sales-invoice-view-drawer';
import { SalesInvoicesTable } from './sales-invoices-table';
import { SalesRegisterFilters } from './sales-register-filters';
import { useSalesRegister } from './sales-register.queries';
import type { useSalesRegisterFilters } from './use-sales-register-filters';
import { useRegisterColumns } from '../views/register-columns';

interface PrintTarget {
  id: string;
  template: PrintTemplateKind;
  manualStyle?: boolean;
}

interface PartyInvoiceTarget {
  customerId?: string;
  invoiceId?: string;
}

export function useSalesInvoicesDrawers() {
  const [viewInvoiceId, setViewInvoiceId] = useState<string | null>(null);
  const [print, setPrint] = useState<PrintTarget | null>(null);
  const [creditInvoiceId, setCreditInvoiceId] = useState<string | null>(null);
  const [quickReturn, setQuickReturn] = useState<PartyInvoiceTarget | null>(null);
  const [offset, setOffset] = useState<CreditOffsetTarget | null>(null);
  const [receipt, setReceipt] = useState<{ customerId: string; invoiceId: string } | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState<VoidDocumentTarget | null>(null);

  return {
    viewInvoiceId, setViewInvoiceId, print, setPrint, creditInvoiceId, setCreditInvoiceId, quickReturn, setQuickReturn,
    offset, setOffset, receipt, setReceipt, batchOpen, setBatchOpen, voidTarget, setVoidTarget,
  };
}

export interface SalesInvoicesDrawersProps {
  drawers: ReturnType<typeof useSalesInvoicesDrawers>;
  defaultTpl: PrintTemplateKind;
  currencyPrefix: string;
  onDuplicate: (invoiceId: string) => void;
  onPostedClaim?: (claimId: string) => void;
  onViewClaim?: (claimNumber: string) => void;
}

export function SalesInvoicesDrawers({ drawers, defaultTpl, currencyPrefix, onDuplicate, onPostedClaim, onViewClaim }: SalesInvoicesDrawersProps) {
  const { viewInvoiceId, print, quickReturn, offset, receipt, batchOpen, voidTarget, creditInvoiceId } = drawers;
  const offsetQuery = useSalesRegister({ customerId: offset?.customerId, docType: 'SI', statusFilter: 'open', slim: true }, Boolean(offset));
  const batchQuery = useSalesRegister(undefined, batchOpen);
  const openForOffset = offset && !offsetQuery.isPending
    ? (offsetQuery.data?.invoices ?? []).filter((row) => row.customerId === offset.customerId)
    : [];
  const printCredit = (creditId: string) => drawers.setPrint({ id: creditId, template: defaultTpl });

  return (
    <>
      <SalesInvoiceViewDrawer
        invoiceId={viewInvoiceId}
        currencyPrefix={currencyPrefix}
        onClose={() => drawers.setViewInvoiceId(null)}
        onPrint={(id) => drawers.setPrint({ id, template: defaultTpl })}
        onDuplicate={onDuplicate}
        onRecordReceipt={(customerId, invoiceId) => drawers.setReceipt({ customerId, invoiceId })}
        onQuickReturn={(customerId, invoiceId) => drawers.setQuickReturn({ customerId, invoiceId })}
      />
      <InvoicePrintModal
        invoiceId={print?.id ?? null} initialTemplate={print?.template ?? defaultTpl}
        manualStyle={print?.manualStyle} onClose={() => drawers.setPrint(null)}
      />
      <QuickReturnDrawer
        key={`${quickReturn?.customerId ?? ''}-${quickReturn?.invoiceId ?? ''}-${quickReturn ? 'open' : 'closed'}`}
        isOpen={Boolean(quickReturn)}
        initialCustomerId={quickReturn?.customerId}
        initialInvoiceId={quickReturn?.invoiceId}
        onClose={() => drawers.setQuickReturn(null)}
        onPostedCredit={printCredit}
        onPostedClaim={onPostedClaim}
        onViewClaim={onViewClaim}
      />
      <SalesCreditDrawer key={creditInvoiceId ?? 'sc-drawer'} invoiceId={creditInvoiceId} onClose={() => drawers.setCreditInvoiceId(null)} onPosted={printCredit} />
      {batchOpen && batchQuery.data && <BatchInvoiceDrawer isOpen data={batchQuery.data} onClose={() => drawers.setBatchOpen(false)} />}
      <ReceivePaymentDrawer
        key={`${receipt?.customerId ?? ''}-${receipt?.invoiceId ?? ''}`}
        partyId={receipt?.customerId}
        invoiceId={receipt?.invoiceId}
        open={Boolean(receipt)}
        onClose={() => drawers.setReceipt(null)}
      />
      <CreditOffsetDrawer
        key={offset?.creditId ?? 'co-drawer'} target={offset} openInvoices={openForOffset}
        currencyPrefix={currencyPrefix} onClose={() => drawers.setOffset(null)}
      />
      <VoidDocumentDialog key={voidTarget?.endpoint ?? 'void-si'} target={voidTarget} onClose={() => drawers.setVoidTarget(null)} />
    </>
  );
}

export interface SalesRegisterPanelProps {
  returnsMode: boolean;
  filters: ReturnType<typeof useSalesRegisterFilters>;
  query: ReturnType<typeof useSalesRegister>;
  currencyPrefix: string;
  defaultTpl: PrintTemplateKind;
  drawers: ReturnType<typeof useSalesInvoicesDrawers>;
  onDuplicate: (invoiceId: string) => void;
}

export function SalesRegisterPanel({
  returnsMode, filters, query, currencyPrefix, defaultTpl, drawers, onDuplicate,
}: SalesRegisterPanelProps) {
  const { t } = useTranslation('sales');
  const { sortBy, sortDir, handleSort, page, pageSize, setPage } = filters;
  const columns = useRegisterColumns(returnsMode ? 'sales-returns' : 'sales-invoices', { sortBy, sortDir, onSort: handleSort });

  const rows = query.data?.invoices ?? [];
  const total = query.data?.totalInvoices ?? rows.length;

  return (
    <>
      <ContainerSection className="space-y-3">
        <SalesRegisterFilters filters={filters} trailing={columns.editor} />
        {query.isError && <QueryErrorState title={t('invoices.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />}
      </ContainerSection>
      <TableContainer flush>
        <SalesInvoicesTable
          rows={rows}
          columns={columns}
          emptyLabel={query.isPending ? t('invoices.loading') : t('invoices.empty')}
          currencyPrefix={currencyPrefix}
          defaultTpl={defaultTpl}
          onView={drawers.setViewInvoiceId}
          onPrint={(id, template, manualStyle) => drawers.setPrint({ id, template, manualStyle })}
          onRecordReceipt={(customerId, invoiceId) => drawers.setReceipt({ customerId, invoiceId })}
          onDuplicate={onDuplicate}
          onQuickReturn={(customerId, invoiceId) => drawers.setQuickReturn({ customerId, invoiceId })}
          onIssueCredit={drawers.setCreditInvoiceId}
          onOffsetCredit={(inv) =>
            drawers.setOffset({
              creditId: inv.id,
              creditNumber: inv.invoiceNumber,
              customerId: inv.customerId,
              customerName: inv.customerName,
              availableCredit: Math.max(0, inv.total - inv.credited),
              defaultDate: inv.invoiceDate,
            })
          }
          onVoid={drawers.setVoidTarget}
        />
      </TableContainer>
      <PaginationBar flush page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
    </>
  );
}
