import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { SearchProductHit } from '../masters/masters-search.api';
import { fetchPosCustomerPrices } from '../pos/pos.api';
import type { SalesDraftLine } from '../sales/sales-lines/sales-line-draft.reducer';

export function useQuotationCustomerPrices(
  customerId: string,
  lines: readonly SalesDraftLine[],
  selectedProducts: ReadonlyMap<string, SearchProductHit>,
  enabled: boolean
): ReadonlyMap<string, SearchProductHit> {
  const productIds = useMemo(
    () => [...new Set(lines.map((line) => line.productId).filter(Boolean))].sort(),
    [lines]
  );
  const priceListQuery = useQuery({
    queryKey: ['quotation-customer-prices', customerId, productIds],
    queryFn: ({ signal }) => fetchPosCustomerPrices(customerId, productIds, undefined, signal),
    enabled: enabled && Boolean(customerId) && productIds.length > 0,
    staleTime: 30_000,
  });

  return useMemo(() => {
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
}
