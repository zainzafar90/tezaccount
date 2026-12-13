import { useEffect, type Dispatch, type SetStateAction } from 'react';
import { fetchMastersSearch, type SearchProductHit } from '../masters/masters-search.api';
import type { SalesDraftLine } from '../sales/sales-lines/sales-line-draft.reducer';
import { hydrateQuotationLines } from './quotation-create-guard';
import type { QuotationDetailResponse } from './quotations.api';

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
