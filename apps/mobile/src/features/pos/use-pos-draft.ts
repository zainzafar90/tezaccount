import type { PosSaleType } from '@tezaccount/shared';
import { useCallback, useMemo, useReducer, useRef, useState, type Dispatch } from 'react';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { cartReducer, type CartAction } from './pos-cart';
import {
  applyResolvedPrices,
  AUTO_PRICE_LIST,
  isNamedPosCustomer,
  resolvePricingState,
  type PosCustomer,
  type PriceListSelection,
} from './pos-pricing';
import { usePosCustomerPrices, usePosPriceListOptions, usePosSmartSettings } from './pos-pricing.api';
import { priceCart } from './pos-quote';

export function usePosDraft(online: boolean, locked: boolean) {
  const { session } = useWorkspace();
  const canViewPrices = accessFor(session).posPricing;
  const lockedRef = useRef(locked);

  lockedRef.current = locked;

  const [cart, rawCartDispatch] = useReducer(cartReducer, []);
  const [customer, setCustomerState] = useState<PosCustomer | null>(null);
  const [rawPriceList, setRawPriceList] = useState<PriceListSelection>(AUTO_PRICE_LIST);
  const [saleType, setSaleTypeState] = useState<PosSaleType>('paid');
  const [paidNowText, setPaidNowTextState] = useState('');
  const settingsQuery = usePosSmartSettings();
  const priceListsEnabled = settingsQuery.data?.priceListsEnabled !== false;
  const priceList = !priceListsEnabled && rawPriceList.kind === 'list' ? AUTO_PRICE_LIST : rawPriceList;
  const optionsQuery = usePosPriceListOptions(true);
  const allOptions = useMemo(() => optionsQuery.data ?? [], [optionsQuery.data]);
  const priceListOptions = useMemo(() => (priceListsEnabled ? allOptions : []), [allOptions, priceListsEnabled]);
  const defaultPriceList = useMemo(() => allOptions.find((pl) => pl.isDefault) ?? null, [allOptions]);
  const optionsKnown = optionsQuery.data !== undefined;
  const sortedIds = useMemo(() => [...new Set(cart.map((line) => line.productId))].sort(), [cart]);
  const pricesQuery = usePosCustomerPrices(customer?.id, sortedIds, priceList);
  const { refetch: refetchPrices } = pricesQuery;
  const pricedCart = useMemo(() => applyResolvedPrices(cart, pricesQuery.data?.prices), [cart, pricesQuery.data?.prices]);
  const resolvedPriceListId = pricesQuery.data?.priceListId ?? null;
  const resolvedPriceListName = pricesQuery.data?.priceListName ?? null;
  const fallbackAutoName = customer?.priceListName ?? defaultPriceList?.name ?? null;
  const autoOptionName = priceList.kind === 'auto' ? (resolvedPriceListName ?? fallbackAutoName) : fallbackAutoName;
  const priced = useMemo(() => priceCart(pricedCart, resolvedPriceListId), [pricedCart, resolvedPriceListId]);
  const pricingState = resolvePricingState({
    cartCount: cart.length,
    online: online && canViewPrices,
    customer,
    selection: priceList,
    optionsKnown,
    defaultPriceListId: defaultPriceList?.id,
    hasData: Boolean(pricesQuery.data),
    fetching: pricesQuery.isFetching,
    hasError: pricesQuery.isError,
  });
  const creditAllowed = settingsQuery.data?.allowPosCreditSales !== false;
  const blockZeroCreditLimit = Boolean(settingsQuery.data?.blockZeroCreditLimit);

  const resetDraft = useCallback(() => {
    rawCartDispatch({ type: 'clear' });
    setCustomerState(null);
    setRawPriceList(AUTO_PRICE_LIST);
    setSaleTypeState('paid');
    setPaidNowTextState('');
  }, []);

  const cartDispatch = useCallback<Dispatch<CartAction>>((action) => {
    if (lockedRef.current) {
      return;
    }

    if (action.type === 'clear') {
      resetDraft();

      return;
    }

    rawCartDispatch(action);
  }, [resetDraft]);

  const setCustomer = useCallback((next: PosCustomer | null) => {
    if (lockedRef.current) {
      return;
    }

    setCustomerState(next);
    setPaidNowTextState('');

    if (!isNamedPosCustomer(next)) {
      setSaleTypeState('paid');
    }
  }, []);

  const setPriceList = useCallback((next: PriceListSelection) => {
    if (lockedRef.current) {
      return;
    }

    setRawPriceList(next);
  }, []);

  const setSaleType = useCallback((next: PosSaleType) => {
    if (lockedRef.current) {
      return;
    }

    setSaleTypeState(next);
  }, []);

  const setPaidNowText = useCallback((next: string) => {
    if (lockedRef.current) {
      return;
    }

    setPaidNowTextState(next);
  }, []);

  const retryPricing = useCallback(() => {
    void refetchPrices();
  }, [refetchPrices]);

  return {
    cart, pricedCart, priced, pricingState, retryPricing, cartDispatch, resetDraft,
    customer, setCustomer, priceList, setPriceList, priceListOptions, defaultPriceList,
    optionsKnown, resolvedPriceListName, autoOptionName, priceListsEnabled,
    saleType: creditAllowed ? saleType : 'paid', setSaleType, paidNowText, setPaidNowText,
    creditAllowed, blockZeroCreditLimit,
  };
}
