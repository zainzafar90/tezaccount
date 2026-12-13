import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { SearchProductHit } from '../masters/masters-search.api';
import { fetchPosCustomerPrices } from '../pos/pos.api';
import { parseExactDecimalInput, type SalesDraftLine } from '../sales/sales-lines/sales-line-draft.reducer';

export type QuotationPricingState = 'ready' | 'loading' | 'unavailable';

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

export function useQuotationCustomerPrices(
  customerId: string,
  lines: readonly SalesDraftLine[],
  selectedProducts: ReadonlyMap<string, SearchProductHit>,
  enabled: boolean
): { effectiveProducts: ReadonlyMap<string, SearchProductHit>; pricingState: QuotationPricingState } {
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
  let pricingState: QuotationPricingState = 'ready';

  if (needsLookup && priceListQuery.isPending) {
    pricingState = 'loading';
  } else if (needsLookup && priceListQuery.isError) {
    pricingState = 'unavailable';
  }

  const effectiveProducts = useMemo(() => {
    const prices = priceListQuery.data?.prices;

    if (!prices) {
      return selectedProducts;
    }

    const next = new Map(selectedProducts);

    for (const [productId, rate] of Object.entries(prices)) {
      const existing = next.get(productId);

      if (existing) {
        next.set(productId, { ...existing, salePriceMinor: rate.unitPriceMinor });
      }
    }

    return next;
  }, [selectedProducts, priceListQuery.data?.prices]);

  return { effectiveProducts, pricingState };
}
