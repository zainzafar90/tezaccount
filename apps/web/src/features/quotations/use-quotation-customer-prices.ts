import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { minorStringToBigInt, minorToNumber, toMinor } from '@tezaccount/shared';
import type { SearchProductHit } from '../masters/masters-search.api';
import { fetchPosCustomerPrices } from '../pos/pos.api';
import {
  isSalesLineQtyOutOfRange,
  isValidSalesLineQty,
  parseExactDecimalInput,
  type ExpectedSalesLinePricing,
  type SalesDraftLine,
} from '../sales/sales-lines/sales-line-draft.reducer';
import type { SavedQuotationLineSnapshot } from './quotations.api';

export type QuotationPricingState = 'ready' | 'loading' | 'unavailable';
export type QuotationDraftErrorKey = 'lines.qtyTooLarge' | 'newInvoice.selectCustomerAndLine' | 'quotations.toast.pricesPending';

export function validateQuotationDraft(
  customerId: string,
  lines: readonly SalesDraftLine[],
  isEditable: boolean,
  pricingState: QuotationPricingState
): { ok: true; valid: SalesDraftLine[] } | { ok: false; errorKey: QuotationDraftErrorKey } {
  if (lines.some((l) => l.productId && isSalesLineQtyOutOfRange(l.qty))) {
    return { ok: false, errorKey: 'lines.qtyTooLarge' };
  }

  const populated = lines.filter((l) => Boolean(l.productId));
  const hasInvalidLine = populated.some((l) => !isValidSalesLineQty(l.qty) || (l.unitPrice.trim() !== '' && !parseExactDecimalInput(l.unitPrice)));

  if (!customerId || populated.length === 0 || hasInvalidLine) {
    return { ok: false, errorKey: 'newInvoice.selectCustomerAndLine' };
  }

  if (isEditable && pricingState !== 'ready') {
    return { ok: false, errorKey: 'quotations.toast.pricesPending' };
  }

  return { ok: true, valid: populated };
}

export function resolveQuotationPricingState(
  needsLookup: boolean,
  isPending: boolean,
  isFetching: boolean,
  isError: boolean
): QuotationPricingState {
  if (!needsLookup) {
    return 'ready';
  }

  if (isPending || isFetching) {
    return 'loading';
  }

  return isError ? 'unavailable' : 'ready';
}

export function didSavedQuotationTotalChange(
  saved: { total: number; totalMinor?: string; lines?: readonly SavedQuotationLineSnapshot[] },
  estimatedTotalMinor: bigint,
  expectedLines?: readonly ExpectedSalesLinePricing[]
): boolean {
  const savedTotalMinor = saved.totalMinor ? minorStringToBigInt(saved.totalMinor) : toMinor(saved.total);

  if (savedTotalMinor !== estimatedTotalMinor) {
    return true;
  }

  if (!saved.lines || !expectedLines) {
    return false;
  }

  if (saved.lines.length !== expectedLines.length) {
    return true;
  }

  return saved.lines.some((actual, idx) => {
    const expected = expectedLines[idx];

    if (!expected) {
      return true;
    }

    const buChanged = Boolean(expected.businessUnitId) && actual.businessUnitId !== expected.businessUnitId;

    return actual.productId !== expected.productId
      || actual.qtyOrdered !== expected.qtyOrdered
      || actual.unitPriceMinor !== expected.unitPriceMinor
      || actual.discountBps !== expected.discountBps
      || actual.taxBps !== expected.taxBps
      || actual.lineTotalMinor !== expected.lineTotalMinor
      || buChanged;
  });
}

export function repricedDocDestination(docType: 'SQ' | 'SO', activeQuoteId: string | undefined, savedId: string) {
  if (docType === 'SO') {
    return { section: 'sales-orders' as const };
  }

  if (!activeQuoteId) {
    return { section: 'sales-quotation-workbench' as const, params: { quoteId: savedId } };
  }

  return null;
}

export function buildQuotationCreateLines(lines: readonly SalesDraftLine[]) {
  return lines.map((l) => ({
    productId: l.productId,
    businessUnitId: l.businessUnitId || undefined,
    qty: Number(l.qty),
    unitPriceMajor: parseExactDecimalInput(l.unitPrice) ?? undefined,
    itemDiscountPct: Number(l.discountPct || 0),
    taxPct: Number(l.taxRatePct || 0),
  }));
}

export {
  buildPipelinePriceGuard,
  freezePipelineCreatePayload,
  hasPendingImmediateReceipt,
  hydrateQuotationLines,
  isDefinitivePipelineError,
  pipelineCreateSignature,
  runFrozenApproveQuote,
  runFrozenPipelineCreate,
  type FrozenPipelineCreate,
  type FrozenQuoteApproval,
} from './quotation-create-guard';

export function buildQuotationUpdateLines(lines: readonly SalesDraftLine[]) {
  return lines.map((l) => ({
    productId: l.productId,
    businessUnitId: l.businessUnitId || undefined,
    qty: Number(l.qty),
    unitPriceMajor: parseExactDecimalInput(l.unitPrice) ?? undefined,
    discountPct: Number(l.discountPct || 0),
    taxRatePct: Number(l.taxRatePct || 0),
  }));
}

export type EffectiveQuotationProduct = SearchProductHit & {
  resolvedDefaultDiscountBps?: number;
  resolvedCustomerDiscountBps?: number;
};

export function useQuotationCustomerPrices(
  customerId: string,
  lines: readonly SalesDraftLine[],
  selectedProducts: ReadonlyMap<string, SearchProductHit>,
  enabled: boolean
): { effectiveProducts: ReadonlyMap<string, EffectiveQuotationProduct>; pricingState: QuotationPricingState } {
  const productIds = useMemo(
    () => [...new Set(lines.map((line) => line.productId).filter(Boolean))].sort(),
    [lines]
  );
  const needsLookup = enabled && Boolean(customerId) && productIds.length > 0;
  const priceListQuery = useQuery({
    queryKey: ['quotation-customer-prices', customerId, productIds],
    queryFn: ({ signal }) => fetchPosCustomerPrices(customerId, productIds, undefined, signal),
    enabled: needsLookup,
    staleTime: 0,
  });
  const pricingState = resolveQuotationPricingState(
    needsLookup,
    priceListQuery.isPending,
    priceListQuery.isFetching,
    priceListQuery.isError
  );

  const effectiveProducts = useMemo(() => {
    const prices = priceListQuery.data?.prices;

    if (!enabled || !prices) {
      return selectedProducts;
    }

    const next = new Map<string, EffectiveQuotationProduct>(selectedProducts);

    for (const [productId, rate] of Object.entries(prices)) {
      const existing = next.get(productId);

      if (existing) {
        next.set(productId, {
          ...existing,
          salePriceMinor: rate.unitPriceMinor,
          resolvedDefaultDiscountBps: rate.defaultDiscountBps,
          resolvedCustomerDiscountBps: rate.customerDiscountBps,
          defaultBusinessUnitId: rate.defaultBusinessUnitId !== undefined ? rate.defaultBusinessUnitId : existing.defaultBusinessUnitId,
        });
      } else {
        next.set(productId, {
          id: productId,
          code: '',
          sku: null,
          name: rate.name ?? '',
          productType: 'stock',
          defaultBusinessUnitId: rate.defaultBusinessUnitId ?? null,
          salePrice: minorToNumber(minorStringToBigInt(rate.unitPriceMinor)),
          salePriceMinor: rate.unitPriceMinor,
          resolvedDefaultDiscountBps: rate.defaultDiscountBps,
          resolvedCustomerDiscountBps: rate.customerDiscountBps,
          purchaseCost: 0,
          lowStockThreshold: 0,
          stockOnHand: 0,
          lots: [],
          status: 'active',
        });
      }
    }

    return next;
  }, [enabled, selectedProducts, priceListQuery.data?.prices]);

  return { effectiveProducts, pricingState };
}
