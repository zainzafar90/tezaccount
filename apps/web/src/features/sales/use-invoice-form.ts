import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SavedDocumentDraft } from '@tezaccount/shared';
import { todayPktIsoDate } from '../../app/format-date';
import type { ComboboxOption } from '../../components/ui/combobox';
import { fetchMastersSearch, type SearchPartyHit, type SearchProductHit } from '../masters/masters-search.api';
import { emptyReceipt } from './inline-receipt-rows';
import type { PostedInvoice } from './new-sales-invoice-parts';
import { createEmptySalesLine, type SalesDraftLine } from './sales-lines/sales-line-draft.reducer';
import { memberToSearchProductHit, mergeMatrixRows, type MatrixLinePick } from '../masters/family-matrix-grid';
import type { SalesInvoiceDetailResponse } from './sales-register.api';
import type { Settlement } from './settlement-plan';
import { useDocumentDraft } from '../drafts/use-document-draft';

const EMPTY_HDR = () => ({ invoiceDate: todayPktIsoDate(), dueDate: '', reference: '', salespersonId: '', notes: '', priceListId: '' });

async function restoreInvoiceDraft({ payload, template }: SavedDocumentDraft) {
  if (payload.kind !== 'invoice') {
    throw new Error('Invoice draft required');
  }

  const ids = [...new Set(payload.lines.map(line => line.productId).filter(Boolean))];
  const batches: Array<Promise<SearchProductHit[]>> = [];

  for (let i = 0; i < ids.length; i += 50) {
    batches.push(fetchMastersSearch<SearchProductHit>('products', '', 50, 0, { ids: ids.slice(i, i + 50) }).then(res => res.items));
  }

  const [party, rows] = await Promise.all([
    payload.customerId ? fetchMastersSearch<SearchPartyHit>('customers', '', 1, 0, { ids: [payload.customerId] }) : undefined,
    Promise.all(batches),
  ]);

  return {
    ...payload,
    hdr: template ? { ...payload.hdr, invoiceDate: todayPktIsoDate() } : payload.hdr,
    receipts: payload.receipts.length ? payload.receipts : [emptyReceipt()],
    selectedCustomer: party?.items[0] ?? null,
    selectedProducts: new Map(rows.flat().map(item => [item.id, item])),
  };
}

function useQuickCreate() {
  const [customerName, setCustomerName] = useState<string | null>(null);
  const [productTarget, setProductTarget] = useState<{ idx: number; name: string } | null>(null);
  const [extraProductOptions, setExtraProductOptions] = useState<Map<string, ComboboxOption>>(() => new Map());

  function rememberProduct(id: string, label: string) {
    setExtraProductOptions((prev) => new Map(prev).set(id, { value: id, label }));
  }

  return { customerName, setCustomerName, productTarget, setProductTarget, extraProductOptions, rememberProduct };
}

export function useInvoiceForm(initialCustomerId?: string, copy?: SalesInvoiceDetailResponse) {
  const { t } = useTranslation('sales');
  const [customerId, setCustomerId] = useState(initialCustomerId ?? '');
  const [selectedCustomer, setSelectedCustomer] = useState<SearchPartyHit | null>(null);
  const [selectedProducts, setSelectedProducts] = useState<Map<string, SearchProductHit>>(() => new Map());
  const [hdr, setHdr] = useState(EMPTY_HDR);
  const [lines, setLines] = useState<SalesDraftLine[]>([createEmptySalesLine('l-1')]);
  const [settlementChoice, setSettlementChoice] = useState<Settlement | null>(null);
  const [receipts, setReceipts] = useState(() => [emptyReceipt()]);
  const [moreOpen, setMoreOpen] = useState(false);
  const [overrideCreditLimit, setOverrideCreditLimit] = useState(false);
  const [posted, setPosted] = useState<PostedInvoice | null>(null);
  const quick = useQuickCreate();
  const idemKeyRef = useRef(crypto.randomUUID());
  const prefilledRef = useRef(false);
  const drafts = useDocumentDraft();

  useEffect(() => {
    if (!copy || prefilledRef.current) {
      return;
    }

    prefilledRef.current = true;
    setCustomerId(copy.customer.id);
    setHdr((h) => ({
      ...h,
      reference: t('newInvoice.copyOf', { number: copy.invoice.invoiceNumber }),
      notes: copy.invoice.notes || '',
      priceListId: copy.invoice.priceListId ?? '',
    }));

    if (copy.lines.length === 0) {
      return;
    }

    setLines(copy.lines.map((l, idx) => ({
      key: `copy-${idx}-${l.id}`, productId: l.productId, lotId: '', businessUnitId: '',
      qty: String(l.qty), unitPrice: String(l.unitPrice), discountPct: '', taxRatePct: '0',
    })));
    const copyIds = [...new Set(copy.lines.map((l) => l.productId))];

    void fetchMastersSearch<SearchProductHit>('products', '', 50, 0, { ids: copyIds })
      .then((res) => setSelectedProducts((prev) => new Map([...prev, ...res.items.map((it) => [it.id, it] as const)])))
      .catch(() => undefined);
  }, [copy, t]);

  async function restore(row: SavedDocumentDraft) {
    const saved = await restoreInvoiceDraft(row);

    idemKeyRef.current = crypto.randomUUID();
    setCustomerId(saved.customerId);
    setSelectedCustomer(saved.selectedCustomer);
    setSelectedProducts(saved.selectedProducts);
    setHdr(saved.hdr);
    setLines(saved.lines);
    setSettlementChoice(saved.settlement);
    setReceipts(saved.receipts);
    setMoreOpen(true);
    setOverrideCreditLimit(false);
  }

  function resetForm(keepParty: boolean) {
    idemKeyRef.current = crypto.randomUUID();
    setLines([createEmptySalesLine(`l-${Date.now()}`)]);
    setHdr((h) => ({ ...EMPTY_HDR(), invoiceDate: keepParty ? h.invoiceDate : todayPktIsoDate() }));
    setReceipts([emptyReceipt()]);
    setOverrideCreditLimit(false);
    setPosted(null);
    drafts.reset();

    if (!keepParty) {
      setCustomerId('');
      setSelectedCustomer(null);
      setSettlementChoice(null);
    }
  }

  function handleCustomerChange(id: string, hit?: SearchPartyHit) {
    setCustomerId(id);
    setSelectedCustomer(hit ?? null);
    setOverrideCreditLimit(false);
    idemKeyRef.current = crypto.randomUUID();
  }

  function handleSelectProduct(idx: number, productId: string, hit?: SearchProductHit) {
    if (hit) {
      setSelectedProducts((prev) => new Map(prev).set(productId, hit));
    }

    setLines((p) => p.map((r, i) => (i === idx ? { ...r, productId, lotId: '' } : r)));
  }

  function handleAddMatrixRows(picks: MatrixLinePick[]) {
    setSelectedProducts((prev) => {
      const next = new Map(prev);

      for (const pick of picks) {
        next.set(pick.member.id, memberToSearchProductHit(pick.member, pick.familyName));
      }

      return next;
    });
    setLines((prev) =>
      mergeMatrixRows(
        prev,
        picks,
        (pick, idx) => ({ ...createEmptySalesLine(`mx-${Date.now()}-${idx}`), productId: pick.member.id, qty: String(pick.qty) }),
        (row) => !row.productId && !row.unitPrice.trim()
      )
    );
  }

  return {
    customerId, selectedCustomer, selectedProducts, hdr, setHdr, lines, setLines, settlementChoice, setSettlementChoice,
    receipts, setReceipts, moreOpen, setMoreOpen, overrideCreditLimit, setOverrideCreditLimit, posted, setPosted, quick,
    idemKeyRef, drafts, resetForm, restore, handleCustomerChange, handleSelectProduct, handleAddMatrixRows,
  };
}
