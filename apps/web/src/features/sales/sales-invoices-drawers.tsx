import { useState } from 'react';
import { VoidDocumentDialog, type VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import { ReceivePaymentDrawer } from '../khata/receive-payment-drawer';
import { BatchInvoiceDrawer } from './batch-invoice-drawer';
import { InvoicePrintModal, type PrintTemplateKind } from './invoice-print-modal';
import { QuickReturnDrawer } from './quick-return/quick-return-drawer';
import { CreditOffsetDrawer, type CreditOffsetTarget } from './receipt-allocate-drawer';
import { SalesCreditDrawer } from './sales-credit-drawer';
import { useSalesRegister } from './sales-register.queries';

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
  const [print, setPrint] = useState<PrintTarget | null>(null);
  const [creditInvoiceId, setCreditInvoiceId] = useState<string | null>(null);
  const [quickReturn, setQuickReturn] = useState<PartyInvoiceTarget | null>(null);
  const [offset, setOffset] = useState<CreditOffsetTarget | null>(null);
  const [receipt, setReceipt] = useState<{ customerId: string; invoiceId: string } | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState<VoidDocumentTarget | null>(null);

  return {
    print, setPrint, creditInvoiceId, setCreditInvoiceId, quickReturn, setQuickReturn,
    offset, setOffset, receipt, setReceipt, batchOpen, setBatchOpen, voidTarget, setVoidTarget,
  };
}

export interface SalesInvoicesDrawersProps {
  drawers: ReturnType<typeof useSalesInvoicesDrawers>;
  defaultTpl: PrintTemplateKind;
  currencyPrefix: string;
  onPostedClaim?: (claimId: string) => void;
  onViewClaim?: (claimNumber: string) => void;
}

export function SalesInvoicesDrawers({ drawers, defaultTpl, currencyPrefix, onPostedClaim, onViewClaim }: SalesInvoicesDrawersProps) {
  const { print, quickReturn, offset, receipt, batchOpen, voidTarget, creditInvoiceId } = drawers;
  const offsetQuery = useSalesRegister({ customerId: offset?.customerId, docType: 'SI', statusFilter: 'open', slim: true }, Boolean(offset));
  const batchQuery = useSalesRegister(undefined, batchOpen);
  const openForOffset = offset && !offsetQuery.isPending
    ? (offsetQuery.data?.invoices ?? []).filter((row) => row.customerId === offset.customerId)
    : [];
  const printCredit = (creditId: string) => drawers.setPrint({ id: creditId, template: defaultTpl });

  return (
    <>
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
