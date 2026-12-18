import { useMemo } from 'react';
import { useTenantQuery } from '../../app/use-tenant-query';
import { minorStringToBigInt, minorToNumber, toMinor } from '@tezaccount/shared';
import { isWalkInCustomerName } from '../sales/default-settlement';
import { useCustomerStatement } from '../sales/sales-register.queries';
import { toPriceListOverride } from '../sales/sales-preview.api';
import { fetchPosCustomerPrices, type PosCustomerPricesResponse } from './pos.api';
import type { PosCartLine } from './pos-cart-lines';
import type { PosCheckoutDraft } from './pos-cart-storage';

const CUSTOM_PRICE_RE = /^\d+(\.\d{1,4})?$/;

export function applyCustomerPriceRates(cart: PosCartLine[], prices: PosCustomerPricesResponse['prices'] | undefined): PosCartLine[] {
  let changed = false;
  const next = cart.map((line) => {
    const price = prices?.[line.productId];
    const nextDiscountBps = price ? price.defaultDiscountBps : line.defaultDiscountBps;

    if (line.customUnitPrice && CUSTOM_PRICE_RE.test(line.customUnitPrice)) {
      const overrideMinor = toMinor(line.customUnitPrice).toString();
      const merged = price ? { ...line, ...price } : line;

      if (overrideMinor !== line.unitPriceMinor || nextDiscountBps !== line.defaultDiscountBps || merged.name !== line.name) {
        changed = true;

        return { ...merged, defaultDiscountBps: nextDiscountBps, unitPriceMinor: overrideMinor, unitPrice: minorToNumber(minorStringToBigInt(overrideMinor)) };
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
  orgId: string, customerId: string, priceListChoice: string, cart: PosCartLine[], isOffline: boolean, defaultPriceListId?: string
) {
  const sortedIds = useMemo(() => [...new Set(cart.map((line) => line.productId))].sort(), [cart]);
  const query = useTenantQuery({
    queryKey: ['pos-customer-prices', orgId, customerId, priceListChoice, sortedIds],
    queryFn: ({ signal }) => fetchPosCustomerPrices(customerId, sortedIds, toPriceListOverride(priceListChoice), signal),
    branchScoped: false,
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

export function usePosCustomerDraft(draftState: PosCheckoutDraft, today: string, allowPosCreditSales: boolean) {
  const stmtQuery = useCustomerStatement(draftState.customerId || null, today, today);
  const activeStatement = stmtQuery.data?.customer.id === draftState.customerId ? stmtQuery.data : undefined;
  const resolvedCustomerName = draftState.customerName || activeStatement?.customer.name || '';
  const isNamedCustomer = Boolean(draftState.customerId) && Boolean(resolvedCustomerName) && !isWalkInCustomerName(resolvedCustomerName);
  const effectiveSaleType: 'paid' | 'credit' = allowPosCreditSales ? draftState.saleType : 'paid';
  const draft = useMemo<PosCheckoutDraft>(
    () => (
      draftState.saleType === effectiveSaleType && draftState.customerName === resolvedCustomerName
        ? draftState
        : { ...draftState, customerName: resolvedCustomerName, saleType: effectiveSaleType }
    ),
    [draftState, effectiveSaleType, resolvedCustomerName]
  );

  return {
    draft,
    isNamedCustomer,
    openBalance: activeStatement?.closingBalance,
    openBalanceMinor: activeStatement?.closingBalanceMinor,
    creditLimit: activeStatement?.customer.creditLimit ?? draft.customerCreditLimit,
    creditLimitMinor: activeStatement?.customer.creditLimitMinor ?? draft.customerCreditLimitMinor,
  };
}
