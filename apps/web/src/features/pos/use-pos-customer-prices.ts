import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { minorStringToBigInt, minorToNumber, toMinor } from '@tezaccount/shared';
import { toPriceListOverride } from '../sales/sales-preview.api';
import { fetchPosCustomerPrices, type PosCustomerPricesResponse } from './pos.api';
import type { PosCartLine } from './pos-cart-types';

const CUSTOM_PRICE_RE = /^\d+(\.\d{1,4})?$/;

export function applyCustomerPriceRates(
  cart: PosCartLine[],
  prices: PosCustomerPricesResponse['prices'] | undefined
): PosCartLine[] {
  let changed = false;
  const next = cart.map((line) => {
    const price = prices?.[line.productId];
    const nextDiscountBps = price ? price.defaultDiscountBps : line.defaultDiscountBps;

    if (line.customUnitPrice && CUSTOM_PRICE_RE.test(line.customUnitPrice)) {
      const overrideMinor = toMinor(line.customUnitPrice).toString();
      const merged = price ? { ...line, ...price } : line;

      if (
        overrideMinor !== line.unitPriceMinor
        || nextDiscountBps !== line.defaultDiscountBps
        || merged.name !== line.name
      ) {
        changed = true;

        return {
          ...merged,
          defaultDiscountBps: nextDiscountBps,
          unitPriceMinor: overrideMinor,
          unitPrice: minorToNumber(minorStringToBigInt(overrideMinor)),
        };
      }

      return line;
    }

    if (!price || (price.unitPriceMinor === line.unitPriceMinor && price.defaultDiscountBps === line.defaultDiscountBps)) {
      return line;
    }

    changed = true;

    return { ...line, ...price, unitPrice: minorToNumber(minorStringToBigInt(price.unitPriceMinor)) };
  });

  return changed ? next : cart;
}

export function usePosCustomerPrices(
  orgId: string,
  customerId: string,
  priceListChoice: string,
  cart: PosCartLine[],
  isOffline: boolean,
  defaultPriceListId?: string
) {
  const sortedIds = useMemo(() => [...new Set(cart.map((line) => line.productId))].sort(), [cart]);
  const query = useQuery({
    queryKey: ['pos-customer-prices', orgId, customerId, priceListChoice, sortedIds],
    queryFn: ({ signal }) => fetchPosCustomerPrices(customerId, sortedIds, toPriceListOverride(priceListChoice), signal),
    enabled: !isOffline && sortedIds.length > 0,
    staleTime: 30_000,
  });
  const offlineRetail = !customerId && (priceListChoice === 'standard' || (!priceListChoice && !defaultPriceListId));
  let pricingState: 'loading' | 'unavailable' | 'ready' = 'ready';

  if (cart.length > 0 && isOffline && !query.data && !offlineRetail) {
    pricingState = 'unavailable';
  } else if (cart.length > 0 && !isOffline && (!query.data || query.isFetching || query.isError)) {
    pricingState = query.isError ? 'unavailable' : 'loading';
  }

  return {
    pricedCart: applyCustomerPriceRates(cart, query.data?.prices),
    priceListId: query.data?.priceListId ?? null,
    priceListName: query.data?.priceListName ?? null,
    pricingState,
  };
}
