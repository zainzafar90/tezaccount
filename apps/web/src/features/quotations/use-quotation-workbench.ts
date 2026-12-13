import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { todayPktIsoDate } from '../../app/format-date';
import type { NavigateFn } from '../../app/nav-items';
import { fetchMastersSearch, type SearchPartyHit, type SearchProductHit } from '../masters/masters-search.api';
import { computeSalesDraftTotals, createEmptySalesLine, MAX_SALES_LINE_QTY, type SalesDraftLine } from '../sales/sales-lines/sales-line-draft.reducer';
import { useCustomerStatement, useSalesRegister } from '../sales/sales-register.queries';
import type { SavedQuotationLineSnapshot } from './quotations.api';
import { useApproveQuotationMutation, useCreatePipelineDocMutation, useQuotationActionMutation, useQuotationDetail, useUpdateQuotationMutation } from './quotations.queries';
import {
  buildPipelinePriceGuard, buildQuotationCreateLines, buildQuotationUpdateLines, didSavedQuotationTotalChange,
  repricedDocDestination, useQuotationCustomerPrices, validateQuotationDraft,
} from './use-quotation-customer-prices';

export function useQuotationWorkbench(onNavigate: NavigateFn, quoteId?: string, initialDocType: 'SQ' | 'SO' = 'SQ') {
  const { t } = useTranslation('sales');
  const regQuery = useSalesRegister({ limit: 1, slim: true });
  const detailQuery = useQuotationDetail(quoteId ?? null);
  const createMut = useCreatePipelineDocMutation();
  const updateMut = useUpdateQuotationMutation();
  const approveMut = useApproveQuotationMutation();
  const actionMut = useQuotationActionMutation();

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
  const hydratedRef = useRef<string | null>(null);
  const idemRef = useRef(crypto.randomUUID());
  const custStmt = useCustomerStatement(!detailQuery.data && customerId ? customerId : null);

  useEffect(() => {
    const d = detailQuery.data;

    if (!d || hydratedRef.current === `${d.quotation.id}-${d.quotation.version}`) {
      return;
    }

    hydratedRef.current = `${d.quotation.id}-${d.quotation.version}`;
    setDocType(d.quotation.docType);
    setCustomerId(d.customer.id);
    setDocDate(d.quotation.docDate);
    setDueDate(d.quotation.dueDate);
    setReference(d.quotation.reference);
    setSalespersonId(d.quotation.salespersonId);
    setNotes(d.quotation.notes);
    setLines(d.lines.map((l) => ({
      key: l.id, productId: l.productId, lotId: '', businessUnitId: l.businessUnitId,
      qty: String(l.qty), unitPrice: l.unitPriceMajor ?? String(l.unitPrice), discountPct: String(l.discountPct), taxRatePct: String(l.taxRatePct),
    })));
    const pIds = [...new Set(d.lines.map((l) => l.productId))];

    if (pIds.length > 0) {
      void fetchMastersSearch<SearchProductHit>('products', '', 50, 0, { ids: pIds })
        .then((res) => setSelectedProducts((prev) => new Map([...prev, ...res.items.map((it) => [it.id, it] as const)])))
        .catch(() => undefined);
    }
  }, [detailQuery.data]);

  const fallbackProducts = useMemo(
    () => new Map((detailQuery.data?.lines ?? []).map((l) => [l.productId, { value: l.productId, label: `${l.productCode} · ${l.productName}` }])),
    [detailQuery.data]
  );

  const d = detailQuery.data;
  const activeQuoteId = d?.quotation.id ?? quoteId;
  const isNew = !activeQuoteId;
  const isEditable = isNew || d?.quotation.status === 'in_progress';
  const defaultDisc = isEditable
    ? (selectedCustomer?.defaultDiscountPct ?? (d?.customer.id === customerId ? (d.customer.defaultDiscountPct ?? 0) : 0))
    : 0;
  const { effectiveProducts, pricingState } = useQuotationCustomerPrices(customerId, lines, selectedProducts, isEditable);
  const totals = computeSalesDraftTotals(lines, effectiveProducts, defaultDisc);
  const activeBank = rcp.bank || regQuery.data?.bankAccounts?.[0]?.code || '230901';

  async function saveDocument() {
    const check = validateQuotationDraft(customerId, lines, isEditable, pricingState);

    if (!check.ok) {
      toast.error(t(check.errorKey, { max: MAX_SALES_LINE_QTY.toLocaleString() }));

      return null;
    }

    if (activeQuoteId && d) {
      const res = await updateMut.mutateAsync({
        quoteId: activeQuoteId,
        payload: {
          expectedVersion: d.quotation.version, customerId, salespersonId: salespersonId || null,
          docDate, dueDate: dueDate || null, reference: reference.trim() || null, notes: notes.trim() || null,
          lines: buildQuotationUpdateLines(check.valid),
        },
      });

      return res.quotation;
    }

    const res = await createMut.mutateAsync({
      docType, requestApproval, idempotencyKey: idemRef.current, customerId, salespersonId: salespersonId || undefined,
      docDate, dueDate: dueDate || undefined, reference: reference.trim() || undefined, notes: notes.trim() || undefined,
      ...buildPipelinePriceGuard(docType, requestApproval, totals), lines: buildQuotationCreateLines(check.valid),
    });

    idemRef.current = crypto.randomUUID();

    return res.document;
  }

  function alertPriceChange(saved: { id: string; docNumber: string; total: number; totalMinor?: string; lines?: readonly SavedQuotationLineSnapshot[] }, forApprove = false) {
    if (!didSavedQuotationTotalChange(saved, totals.estimatedTotalMinor, totals.pricedLines)) {
      return false;
    }

    const vars = { docNumber: saved.docNumber, before: totals.estimatedTotal.toFixed(2), after: saved.total.toFixed(2) };

    if (forApprove) {
      toast.error(t('quotations.toast.priceChanged', vars));
    } else {
      toast.warning(t('quotations.toast.priceChangedSaved', vars));
    }

    const dest = repricedDocDestination(docType, activeQuoteId, saved.id);

    if (dest) {
      onNavigate(dest.section, dest.params);
    }

    return true;
  }

  async function handleSaveAndClose() {
    try {
      const saved = await saveDocument();

      if (!saved || alertPriceChange(saved)) {
        return;
      }

      toast.success(t('quotations.toast.saved', { docNumber: saved.docNumber }));
      onNavigate(docType === 'SO' ? 'sales-orders' : 'sales-quotations');
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  async function handleSaveAndPrint() {
    if (!isEditable && activeQuoteId) {
      setPrintQuoteId(activeQuoteId);

      return;
    }

    try {
      const saved = await saveDocument();

      if (!saved || alertPriceChange(saved)) {
        return;
      }

      toast.success(t('quotations.toast.saved', { docNumber: saved.docNumber }));

      if (!activeQuoteId && docType === 'SQ') {
        onNavigate('sales-quotation-workbench', { quoteId: saved.id });
      }

      setPrintQuoteId(saved.id);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  async function handleApproveAndPost() {
    try {
      const saved = await saveDocument();

      if (!saved || alertPriceChange(saved, true)) {
        return;
      }

      const paidNow = rcp.open && Number(rcp.amount) > 0 ? rcp.amount.trim() : '';
      const approved = await approveMut.mutateAsync({
        quoteId: saved.id,
        payload: {
          expectedVersion: saved.version, invoiceDate: todayPktIsoDate(), idempotencyKey: idemRef.current,
          inlineReceipt: paidNow ? { amountMajor: paidNow, paymentMode: rcp.mode, bankAccountCode: activeBank } : undefined,
        },
      });

      idemRef.current = crypto.randomUUID();
      toast.success(t('quotations.toast.approvedInvoice', { invoiceNumber: approved.invoice.invoiceNumber }));
      setPostedInvoiceId(approved.invoice.id);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return {
    requestApproval: isNew && requestApproval, setRequestApproval,
    regQuery, detailQuery, d, activeQuoteId, isNew, isEditable, docType, setDocType,
    customerId, setCustomerId, selectedCustomer, setSelectedCustomer, custStmt,
    selectedProducts, setSelectedProducts, fallbackProducts, docDate, setDocDate, dueDate, setDueDate,
    reference, setReference, salespersonId, setSalespersonId, notes, setNotes, lines, setLines,
    rcp, setRcp, activeBank, defaultDisc, totals, effectiveProducts, printQuoteId, setPrintQuoteId,
    postedInvoiceId, setPostedInvoiceId, actionMut,
    isBusy: createMut.isPending || updateMut.isPending || approveMut.isPending || actionMut.isPending,
    handleSaveAndClose, handleSaveAndPrint, handleApproveAndPost,
  };
}
