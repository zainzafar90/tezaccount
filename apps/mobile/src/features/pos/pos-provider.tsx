import { useQueryClient } from '@tanstack/react-query';
import type { MinorUnits } from '@tezaccount/shared';
import { randomUUID } from 'expo-crypto';
import { createContext, useCallback, useContext, useMemo, useRef, type ReactNode } from 'react';
import { queryKeys } from '../../core/query-keys';
import { useWorkspace } from '../auth/workspace-context';
import { buildCheckoutPayload, localIsoDate } from './pos-checkout-payload';
import {
  assertCreditSaleReady,
  createPendingCreditSubmission,
  type PendingCreditSubmission,
} from './pos-credit-idempotency';
import { priceListOverrideFor } from './pos-pricing';
import type { QueuedSale } from './pos-queue';
import { postFlushInvalidations, type FlushResult } from './pos-sync';
import { usePosCreditRunner } from './use-pos-credit-runner';
import { usePosDraft } from './use-pos-draft';
import { usePosQueue } from './use-pos-queue';
import { usePosSync, type SyncStatus } from './use-pos-sync';

export interface CreditSaleRequest {
  paidNowMinor: MinorUnits;
  overrideCreditLimit: boolean;
}

type PosDraftValue = Omit<ReturnType<typeof usePosDraft>, 'resetDraft'>;

interface PosContextValue extends PosDraftValue {
  sales: QueuedSale[];
  storageWarning: string | null;
  sync: SyncStatus;
  creditSubmitting: boolean;
  pendingCredit: PendingCreditSubmission | null;
  syncNow: () => Promise<void>;
  completeSale: (tenderedMinor: MinorUnits) => QueuedSale;
  completeCreditSale: (request: CreditSaleRequest) => Promise<QueuedSale>;
  retryPendingCredit: () => Promise<QueuedSale>;
  discardPendingCredit: () => void;
  dismissSale: (id: string) => void;
}

const PosContext = createContext<PosContextValue | null>(null);

export function PosProvider({
  organizationId,
  autoSync = true,
  children,
}: {
  organizationId: string;
  autoSync?: boolean;
  children: ReactNode;
}) {
  const client = useQueryClient();
  const { scope } = useWorkspace();
  const { sales, warning, dispatch, getSales } = usePosQueue(organizationId);
  const onSignedOut = useCallback(() => {
    void client.invalidateQueries({ queryKey: queryKeys.session });
  }, [client]);
  const onQueueSettled = useCallback((result: FlushResult) => {
    const refresh = postFlushInvalidations(result);

    if (refresh.catalog) {
      void client.invalidateQueries({ queryKey: queryKeys.catalog(organizationId), refetchType: 'all' });
    }

    if (refresh.sales) {
      void client.invalidateQueries({ queryKey: queryKeys.sales(scope) });
    }
  }, [client, organizationId, scope]);
  const { status, syncNow } = usePosSync({ getSales, dispatch, onSignedOut, onQueueSettled, autoSync });
  const resetDraftRef = useRef<() => void>(() => undefined);
  const retryPricingRef = useRef<() => void>(() => undefined);
  const resetProxy = useCallback(() => resetDraftRef.current(), []);
  const retryProxy = useCallback(() => retryPricingRef.current(), []);
  const credit = usePosCreditRunner({
    organizationId, scope, online: status.online, getSales, dispatch, resetDraft: resetProxy, retryPricing: retryProxy,
  });
  const draft = usePosDraft(status.online, credit.submitting);
  const {
    cart, pricedCart, priced, pricingState, retryPricing, cartDispatch, resetDraft,
    customer, setCustomer, priceList, setPriceList, priceListOptions, defaultPriceList, optionsKnown,
    resolvedPriceListName, autoOptionName, priceListsEnabled, saleType, setSaleType, paidNowText, setPaidNowText,
    creditAllowed, blockZeroCreditLimit,
  } = draft;

  resetDraftRef.current = resetDraft;
  retryPricingRef.current = retryPricing;

  const completeSale = useCallback((tenderedMinor: MinorUnits): QueuedSale => {
    if (credit.submittingRef.current || credit.pendingRef.current) {
      throw new Error('Resolve the pending credit sale before taking a cash payment');
    }

    if (pricingState !== 'ready') {
      throw new Error('Wait for prices to update before completing this sale');
    }

    const id = `mobile-${randomUUID()}`;
    const payload = buildCheckoutPayload({
      saleType: 'paid', customerId: customer?.id, priceListId: priceListOverrideFor(priceList),
      lines: pricedCart, quote: priced.quote, tenderedMinor, saleDate: localIsoDate(new Date()),
      clientOfflineId: id, capturedOffline: !status.online,
    });

    dispatch({
      type: 'enqueue',
      sale: {
        id, createdAt: Date.now(), payload, lines: pricedCart, totalMinor: priced.quote.totalMinor,
        tenderedMinor: tenderedMinor.toString(), customerName: customer?.businessName, priceListName: resolvedPriceListName, saleType: 'paid',
      },
    });
    resetDraft();
    void syncNow();

    const saved = getSales().find((sale) => sale.id === id);

    if (!saved) {
      throw new Error('Sale was not saved on this phone');
    }

    return saved;
  }, [credit.pendingRef, credit.submittingRef, customer, dispatch, getSales, priceList, priced.quote, pricedCart, pricingState, resetDraft, resolvedPriceListName, status.online, syncNow]);

  const completeCreditSale = useCallback(async (request: CreditSaleRequest): Promise<QueuedSale> => {
    const ready = { online: status.online, creditAllowed, pricingState, customer };

    assertCreditSaleReady(ready);

    const activeCustomer = ready.customer;
    const id = `mobile-${randomUUID()}`;
    const payload = buildCheckoutPayload({
      saleType: 'credit', customerId: activeCustomer.id, priceListId: priceListOverrideFor(priceList),
      lines: pricedCart, quote: priced.quote, paidNowMinor: request.paidNowMinor,
      overrideCreditLimit: request.overrideCreditLimit, saleDate: localIsoDate(new Date()), clientOfflineId: id,
    });
    const submission = createPendingCreditSubmission({
      id, createdAt: Date.now(), payload, lines: pricedCart, totalMinor: priced.quote.totalMinor,
      tenderedMinor: request.paidNowMinor.toString(), customerName: activeCustomer.businessName, priceListName: resolvedPriceListName,
    });

    return credit.startSubmission(submission);
  }, [credit, creditAllowed, customer, priceList, priced.quote, pricedCart, pricingState, resolvedPriceListName, status.online]);

  const dismissSale = useCallback((id: string) => dispatch({ type: 'dismiss', id }), [dispatch]);

  const value = useMemo<PosContextValue>(() => ({
    cart, pricedCart, priced, pricingState, retryPricing, cartDispatch,
    customer, setCustomer, priceList, setPriceList, priceListOptions, defaultPriceList, optionsKnown,
    resolvedPriceListName, autoOptionName, priceListsEnabled, saleType, setSaleType, paidNowText, setPaidNowText,
    creditAllowed, blockZeroCreditLimit, sales, storageWarning: warning, sync: status,
    creditSubmitting: credit.submitting, pendingCredit: credit.pending, syncNow, completeSale, completeCreditSale,
    retryPendingCredit: credit.retryPending, discardPendingCredit: credit.discardPending, dismissSale,
  }), [
    cart, pricedCart, priced, pricingState, retryPricing, cartDispatch,
    customer, setCustomer, priceList, setPriceList, priceListOptions, defaultPriceList, optionsKnown,
    resolvedPriceListName, autoOptionName, priceListsEnabled, saleType, setSaleType, paidNowText, setPaidNowText,
    creditAllowed, blockZeroCreditLimit, sales, warning, status,
    credit.submitting, credit.pending, credit.retryPending, credit.discardPending, syncNow, completeSale, completeCreditSale, dismissSale,
  ]);

  return <PosContext.Provider value={value}>{children}</PosContext.Provider>;
}

export function usePos(): PosContextValue {
  const value = useContext(PosContext);

  if (!value) {
    throw new Error('usePos must be used inside PosProvider');
  }

  return value;
}
