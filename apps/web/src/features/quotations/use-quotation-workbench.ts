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
import { buildPipelinePriceGuard, hasPendingImmediateReceipt, hydrateQuotationLines, runFrozenApproveQuote, saveOrUpdateQuotationDoc, type FrozenPipelineCreate, type FrozenQuoteApproval } from './quotation-create-guard';
import { buildQuotationCreateLines, buildQuotationUpdateLines, didSavedQuotationTotalChange, repricedDocDestination, useQuotationCustomerPrices, validateQuotationDraft } from './use-quotation-customer-prices';

export function useQuotationWorkbench(onNavigate: NavigateFn, quoteId?: string, initialDocType: 'SQ' | 'SO' = 'SQ') {
  const { t } = useTranslation('sales');
  const [createdQuoteId, setCreatedQuoteId] = useState<string | null>(null);
  const [hasPendingCreate, setHasPendingCreate] = useState(false);
  const [hasPendingApproval, setHasPendingApproval] = useState(false);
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
  const pendingCreateRef = useRef<FrozenPipelineCreate | null>(null);
  const pendingApproveRef = useRef<FrozenQuoteApproval | null>(null);
  const savedQuoteRef = useRef<{ id: string; version: number; docType: 'SQ' | 'SO' } | null>(null);
  const effectiveQuoteId = quoteId ?? createdQuoteId ?? undefined;
  const regQuery = useSalesRegister({ limit: 1, slim: true });
  const detailQuery = useQuotationDetail(effectiveQuoteId ?? null);
  const createMut = useCreatePipelineDocMutation();
  const updateMut = useUpdateQuotationMutation();
  const approveMut = useApproveQuotationMutation();
  const actionMut = useQuotationActionMutation();
  const custStmt = useCustomerStatement(!detailQuery.data && customerId ? customerId : null);

  useEffect(() => {
    const d = detailQuery.data;

    if (!d || hydratedRef.current === `${d.quotation.id}-${d.quotation.version}`) {
      return;
    }

    hydratedRef.current = `${d.quotation.id}-${d.quotation.version}`;
    setDocType(d.quotation.docType); setCustomerId(d.customer.id); setDocDate(d.quotation.docDate); setDueDate(d.quotation.dueDate);
    setReference(d.quotation.reference); setSalespersonId(d.quotation.salespersonId); setNotes(d.quotation.notes); setLines(hydrateQuotationLines(d));
    const pIds = [...new Set(d.lines.map((l) => l.productId))];

    if (pIds.length > 0) {
      void fetchMastersSearch<SearchProductHit>('products', '', 50, 0, { ids: pIds })
        .then((res) => setSelectedProducts((prev) => new Map([...prev, ...res.items.map((it) => [it.id, it] as const)])))
        .catch(() => undefined);
    }
  }, [detailQuery.data]);

  const fallbackProducts = useMemo(() => new Map((detailQuery.data?.lines ?? []).map((l) => [l.productId, { value: l.productId, label: `${l.productCode} · ${l.productName}` }])), [detailQuery.data]);

  const d = detailQuery.data;
  const activeQuoteId = d?.quotation.id ?? effectiveQuoteId;
  const isNew = !activeQuoteId;
  const isDocEditable = d ? d.quotation.status === 'in_progress' : (!quoteId || Boolean(createdQuoteId));
  const isSubmissionLocked = hasPendingApproval || hasPendingCreate;
  const isEditable = isDocEditable && !isSubmissionLocked;
  const defaultDisc = isDocEditable ? (selectedCustomer?.defaultDiscountPct ?? (d?.customer.id === customerId ? (d.customer.defaultDiscountPct ?? 0) : 0)) : 0;
  const { effectiveProducts, pricingState } = useQuotationCustomerPrices(customerId, lines, selectedProducts, isDocEditable);
  const totals = computeSalesDraftTotals(lines, effectiveProducts, defaultDisc);
  const activeBank = rcp.bank || regQuery.data?.bankAccounts?.[0]?.code || '230901';

  async function saveDocument(enforceQuoteGuard = false) {
    if (pendingApproveRef.current) {
      toast.error(t('quotations.toast.pendingApprovalUnresolved', { defaultValue: 'Approval is still unresolved. Retry Approve & Post or reload the register.' }));

      return null;
    }

    const check = validateQuotationDraft(customerId, lines, isDocEditable, pricingState);

    if (!check.ok) {
      toast.error(t(check.errorKey, { max: MAX_SALES_LINE_QTY.toLocaleString() }));

      return null;
    }

    const tracked = savedQuoteRef.current;
    const loadedExisting = activeQuoteId && d
      ? { id: activeQuoteId, version: tracked?.id === activeQuoteId ? Math.max(tracked.version, d.quotation.version) : d.quotation.version, docType: d.quotation.docType }
      : null;

    try {
      const saved = await saveOrUpdateQuotationDoc({
        existing: loadedExisting, docType, savedQuoteRef, pendingCreateRef, idemRef,
        createDraft: { docType, requestApproval, customerId, salespersonId: salespersonId || undefined, docDate, dueDate: dueDate || undefined, reference: reference.trim() || undefined, notes: notes.trim() || undefined, lines: buildQuotationCreateLines(check.valid) },
        priceGuard: buildPipelinePriceGuard(docType, requestApproval, totals, enforceQuoteGuard),
        update: async (id, expectedVersion) => (await updateMut.mutateAsync({ quoteId: id, payload: { expectedVersion, customerId, salespersonId: salespersonId || null, docDate, dueDate: dueDate || null, reference: reference.trim() || null, notes: notes.trim() || null, lines: buildQuotationUpdateLines(check.valid) } })).quotation,
        create: async (payload) => (await createMut.mutateAsync(payload)).document,
      });

      hydratedRef.current = `${saved.id}-${saved.version}`;

      if (!activeQuoteId && docType === 'SQ') {
        setCreatedQuoteId(saved.id);
      }

      return saved;
    } finally {
      setHasPendingCreate(Boolean(pendingCreateRef.current));
    }
  }

  function alertPriceChange(saved: { id: string; docNumber: string; total: number; totalMinor?: string; lines?: readonly SavedQuotationLineSnapshot[] }, forApprove = false) {
    if (!didSavedQuotationTotalChange(saved, totals.estimatedTotalMinor, totals.pricedLines)) {
      return false;
    }

    const vars = { docNumber: saved.docNumber, before: totals.estimatedTotal.toFixed(2), after: saved.total.toFixed(2) };
    const dest = repricedDocDestination(docType, activeQuoteId, saved.id);

    toast[forApprove ? 'error' : 'warning'](t(forApprove ? 'quotations.toast.priceChanged' : 'quotations.toast.priceChangedSaved', vars));

    if (dest) {
      onNavigate(dest.section, dest.params);
    }

    return true;
  }

  async function saveAndNotify(blockWithReceipt: boolean, onSaved: (saved: { id: string; docNumber: string }) => void) {
    if (blockWithReceipt && hasPendingImmediateReceipt(docType, requestApproval, isDocEditable, rcp)) {
      toast.error(t('quotations.toast.clearReceiptFirst'));

      return;
    }

    try {
      const saved = await saveDocument();

      if (!saved || alertPriceChange(saved)) {
        return;
      }

      toast.success(t('quotations.toast.saved', { docNumber: saved.docNumber }));
      onSaved(saved);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  function handleSaveAndClose() {
    return saveAndNotify(true, () => onNavigate(docType === 'SO' ? 'sales-orders' : 'sales-quotations'));
  }

  function handleSaveAndPrint() {
    if (!isDocEditable && activeQuoteId) {
      setPrintQuoteId(activeQuoteId);

      return;
    }

    return saveAndNotify(!activeQuoteId, (saved) => setPrintQuoteId(saved.id));
  }

  async function handleApproveAndPost() {
    try {
      const approved = await runFrozenApproveQuote(pendingApproveRef, async () => {
        const saved = await saveDocument(true);

        if (!saved || alertPriceChange(saved, true)) {
          return null;
        }

        const paidNow = rcp.open && Number(rcp.amount) > 0 ? rcp.amount.trim() : '';

        return {
          quoteId: saved.id, version: saved.version,
          payload: { expectedVersion: saved.version, invoiceDate: todayPktIsoDate(), idempotencyKey: crypto.randomUUID(), inlineReceipt: paidNow ? { amountMajor: paidNow, paymentMode: rcp.mode, bankAccountCode: activeBank } : undefined },
        };
      }, (vars) => approveMut.mutateAsync(vars));

      if (!approved) {
        return;
      }

      toast.success(t('quotations.toast.approvedInvoice', { invoiceNumber: approved.invoice.invoiceNumber }));
      setPostedInvoiceId(approved.invoice.id);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setHasPendingApproval(Boolean(pendingApproveRef.current));
    }
  }

  return {
    requestApproval: isNew && requestApproval, setRequestApproval, regQuery, detailQuery, d, activeQuoteId, isNew, isEditable,
    hasPendingCreate, hasPendingApproval, isSubmissionLocked,
    docType, setDocType, customerId, setCustomerId, selectedCustomer, setSelectedCustomer, custStmt, selectedProducts, setSelectedProducts,
    fallbackProducts, docDate, setDocDate, dueDate, setDueDate, reference, setReference, salespersonId, setSalespersonId,
    notes, setNotes, lines, setLines, rcp, setRcp, activeBank, defaultDisc, totals, effectiveProducts, printQuoteId, setPrintQuoteId,
    postedInvoiceId, setPostedInvoiceId, actionMut,
    isBusy: createMut.isPending || updateMut.isPending || approveMut.isPending || actionMut.isPending,
    handleSaveAndClose, handleSaveAndPrint, handleApproveAndPost,
  };
}
