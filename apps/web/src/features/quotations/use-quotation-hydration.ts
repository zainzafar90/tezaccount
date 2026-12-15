import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { todayPktIsoDate } from '../../app/format-date';
import { fetchMastersSearch, type SearchPartyHit, type SearchProductHit } from '../masters/masters-search.api';
import { createEmptySalesLine, type SalesDraftLine } from '../sales/sales-lines/sales-line-draft.reducer';
import type { QuotationDetailResponse } from './quotations.api';

function hydrateQuotationLines(detail: QuotationDetailResponse): SalesDraftLine[] {
  return detail.lines.map((l) => ({
    key: l.id, productId: l.productId, lotId: '', businessUnitId: l.businessUnitId,
    qty: String(l.qty), unitPrice: l.unitPriceMajor ?? String(l.unitPrice),
    discountPct: String(l.discountPct), taxRatePct: String(l.taxRatePct),
  }));
}

export function useQuotationDraftFields(initialDocType: 'SQ' | 'SO') {
  const [requestApproval, setRequestApproval] = useState(false);
  const [docType, setDocType] = useState<'SQ' | 'SO'>(initialDocType);
  const [customerId, setCustomerId] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<SearchPartyHit | null>(null);
  const [selectedProducts, setSelectedProducts] = useState<Map<string, SearchProductHit>>(() => new Map());
  const [docDate, setDocDate] = useState(() => todayPktIsoDate());
  const [dueDate, setDueDate] = useState(() => todayPktIsoDate());
  const [reference, setReference] = useState('');
  const [salespersonId, setSalespersonId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<SalesDraftLine[]>(() => [createEmptySalesLine('ql-1')]);
  const [rcp, setRcp] = useState({ open: false, amount: '', bank: '', mode: 'cash' });
  const [printQuoteId, setPrintQuoteId] = useState<string | null>(null);
  const [postedInvoiceId, setPostedInvoiceId] = useState<string | null>(null);

  return {
    requestApproval, setRequestApproval, docType, setDocType, customerId, setCustomerId, selectedCustomer, setSelectedCustomer,
    selectedProducts, setSelectedProducts, docDate, setDocDate, dueDate, setDueDate, reference, setReference,
    salespersonId, setSalespersonId, notes, setNotes, lines, setLines, rcp, setRcp,
    printQuoteId, setPrintQuoteId, postedInvoiceId, setPostedInvoiceId,
  };
}

export interface QuotationHydrationSetters {
  setDocType: (val: 'SQ' | 'SO') => void;
  setCustomerId: (val: string) => void;
  setDocDate: (val: string) => void;
  setDueDate: (val: string) => void;
  setReference: (val: string) => void;
  setSalespersonId: (val: string) => void;
  setNotes: (val: string) => void;
  setLines: (val: SalesDraftLine[]) => void;
  setSelectedProducts: Dispatch<SetStateAction<Map<string, SearchProductHit>>>;
}

export function useQuotationDetailHydration(
  detail: QuotationDetailResponse | undefined,
  hydratedRef: { current: string | null },
  setters: QuotationHydrationSetters
) {
  useEffect(() => {
    if (!detail || hydratedRef.current === `${detail.quotation.id}-${detail.quotation.version}`) {
      return;
    }

    hydratedRef.current = `${detail.quotation.id}-${detail.quotation.version}`;
    setters.setDocType(detail.quotation.docType);
    setters.setCustomerId(detail.customer.id);
    setters.setDocDate(detail.quotation.docDate);
    setters.setDueDate(detail.quotation.dueDate);
    setters.setReference(detail.quotation.reference);
    setters.setSalespersonId(detail.quotation.salespersonId);
    setters.setNotes(detail.quotation.notes);
    setters.setLines(hydrateQuotationLines(detail));
    const pIds = [...new Set(detail.lines.map((l) => l.productId))];

    if (pIds.length > 0) {
      void fetchMastersSearch<SearchProductHit>('products', '', 50, 0, { ids: pIds })
        .then((res) => setters.setSelectedProducts((prev) => new Map([...prev, ...res.items.map((it) => [it.id, it] as const)])))
        .catch(() => undefined);
    }
  }, [detail, hydratedRef, setters]);
}
