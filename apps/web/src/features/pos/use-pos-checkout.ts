import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { minorStringToBigInt, posCheckoutSchema, toMinor, type PosQuote } from '@tezaccount/shared';
import { ApiHttpError, isActiveWorkspace } from '../../app/http-client';
import { apiErrorMessage } from '../../app/api-error-message';
import { invalidateLedgerQueries } from '../../app/query-keys';
import { beginWorkflow } from '../../app/workflow-events';
import { postPosCheckout, type PosReceiptDto } from './pos.api';
import type { PosCartLine } from './pos-cart-panel';
import { reuseOrCreateClientOfflineId, savePosCart, type PosCheckoutDraft, type SubmittedPosSale } from './pos-cart-storage';
import type { PosLineDraft } from './pos-rapid-drafts';
import {
  buildPosCheckoutPayload, freezeSubmittedSale, isDefinitivePosClientError,
  isInvalidPosTender, isPosQuoteOutOfRange, offlineEnqueueErrorKey,
} from './pos-checkout-payload';
import type { QueuedPosOrder } from './pos-offline-queue';

export interface UsePosCheckoutParams {
  orgId: string;
  userId: string;
  today: string;
  initialClientOfflineId: string | null;
  initialSubmitted: SubmittedPosSale | null;
  cart: PosCartLine[]; lineDrafts?: Record<string, PosLineDraft>; cartTotal: number; quote: PosQuote;
  pricingState: 'loading' | 'unavailable' | 'ready';
  hasPendingLineEdit?: boolean;
  canOverridePrice?: boolean;
  discountExceedsSubtotal?: boolean;
  draft: PosCheckoutDraft;
  activeBankCode: string;
  postingBranchId: string | null;
  overrideCreditLimit: boolean;
  isNamedCustomer: boolean;
  isOffline: boolean;
  onEnqueueOffline: (order: QueuedPosOrder) => void;
  onReceipt: (receipt: PosReceiptDto) => void;
  onResetCart: () => void;
}

export function usePosCheckout(params: UsePosCheckoutParams) {
  const { t } = useTranslation('pos');
  const qc = useQueryClient();
  const clientOfflineIdRef = useRef<string | null>(params.initialClientOfflineId);
  const submittedRef = useRef<SubmittedPosSale | null>(params.initialSubmitted);
  const [hasPendingRetry, setHasPendingRetry] = useState(() => Boolean(params.initialSubmitted));
  const [pendingRetryIsCredit, setPendingRetryIsCredit] = useState(() => params.initialSubmitted?.payload.saleType === 'credit');
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    const drafts = params.lineDrafts && Object.keys(params.lineDrafts).length > 0 ? params.lineDrafts : undefined;

    savePosCart(params.orgId, {
      cart: params.cart, ...(drafts ? { lineDrafts: drafts } : {}),
      clientOfflineId: clientOfflineIdRef.current, draft: params.draft, submitted: submittedRef.current,
    });
  }, [params.orgId, params.cart, params.lineDrafts, params.draft]);

  function clearSubmission() {
    clientOfflineIdRef.current = null;
    submittedRef.current = null;
    setHasPendingRetry(false);
    setPendingRetryIsCredit(false);
  }

  async function checkout() {
    const pendingPayload = submittedRef.current?.payload;
    const finish = beginWorkflow({ workflow: 'pos_checkout', retry: Boolean(pendingPayload) });

    function blocked(message: string) {
      finish('blocked');
      toast.error(message);
    }

    if (!isActiveWorkspace(params.orgId)) {
      return blocked(t('page.toast.queueUnavailable'));
    }

    if (params.cart.length === 0 && !submittedRef.current) {
      return blocked(t('page.toast.emptyCart'));
    }

    if (!pendingPayload) {
      if (params.hasPendingLineEdit) {
        return blocked(t('rapid.finishEditingLine'));
      }

      if (params.canOverridePrice === false && params.cart.some((line) => Boolean(line.customUnitPrice))) {
        return blocked(t('cart.pricesUnavailable'));
      }

      if (params.discountExceedsSubtotal) {
        return blocked(t('cart.invalidAmountHint'));
      }

      if (params.draft.saleType !== 'credit' && minorStringToBigInt(params.quote.totalMinor) <= 0n) {
        return blocked(t('cart.zeroTotalPaidBlocked'));
      }

      if (params.pricingState !== 'ready') {
        return blocked(params.pricingState === 'loading' ? t('cart.checkingPrices') : t('cart.pricesUnavailable'));
      }

      if (isInvalidPosTender(params.draft.tendered) || isPosQuoteOutOfRange(params.quote, params.draft.tendered, params.cart)) {
        return blocked(t('cart.invalidAmountHint'));
      }

      const trimmedTender = params.draft.tendered.trim();

      const quoteTotalMinor = minorStringToBigInt(params.quote.totalMinor);
      const tenderedMinor = trimmedTender ? toMinor(trimmedTender) : 0n;

      if (params.isOffline && params.draft.saleType !== 'credit' && trimmedTender && tenderedMinor < quoteTotalMinor) {
        return blocked(t('cart.invalidAmountHint'));
      }

      if (params.draft.saleType === 'credit' && !params.isNamedCustomer) {
        return blocked(t('cart.creditCustomerRequired'));
      }

      if (params.draft.saleType === 'credit' && params.isOffline) {
        return blocked(t('page.toast.creditOfflineBlocked'));
      }

      if (params.draft.saleType === 'credit' && quoteTotalMinor > 0n && tenderedMinor >= quoteTotalMinor) {
        return blocked(t('cart.creditFullAmountHint'));
      }
    } else if (pendingPayload.saleType === 'credit' && params.isOffline) {
      return blocked(t('page.toast.creditOfflineBlocked'));
    }

    const clientOfflineId = reuseOrCreateClientOfflineId(clientOfflineIdRef.current);
    const sale: SubmittedPosSale = freezeSubmittedSale(
      submittedRef.current,
      () => ({
        payload: buildPosCheckoutPayload(
          { ...params.draft, bankAccountCode: params.activeBankCode }, params.cart, params.today,
          clientOfflineId, params.overrideCreditLimit, params.quote, params.isOffline
        ),
        summaryTotal: params.cartTotal,
      }),
      params.postingBranchId
    );

    if (params.isOffline) {
      const blockKey = offlineEnqueueErrorKey(sale.payload, sale.summaryTotal);

      if (blockKey) {
        return blocked(t(blockKey));
      }

      if (!params.userId) {
        return blocked(t('page.toast.queueUnavailable'));
      }

      params.onEnqueueOffline({ clientOfflineId, queuedAt: new Date().toISOString(), payload: sale.payload, summaryTotal: sale.summaryTotal, branchId: sale.branchId });
      finish('queued');
      clearSubmission();
      params.onResetCart();
      toast.success(t('page.toast.queued'));

      return;
    }

    if (!pendingPayload && !posCheckoutSchema.safeParse(sale.payload).success) {
      return blocked(t('cart.invalidAmountHint'));
    }

    clientOfflineIdRef.current = clientOfflineId;
    submittedRef.current = sale;
    setHasPendingRetry(true);
    setPendingRetryIsCredit(sale.payload.saleType === 'credit');
    savePosCart(params.orgId, { cart: params.cart, clientOfflineId, draft: params.draft, submitted: sale });

    setIsBusy(true);

    try {
      const res = await postPosCheckout(sale.payload, sale.branchId, sale.summaryTotal);

      finish('success');
      params.onReceipt(res.receipt);
      clearSubmission();
      params.onResetCart();
      invalidateLedgerQueries(qc);
      void qc.invalidateQueries({ queryKey: ['customer-statement'] });
    } catch (error) {
      finish('failure');

      if (error instanceof ApiHttpError && error.status === 412) {
        void qc.invalidateQueries({ queryKey: ['pos-customer-prices'] });
      }

      if (isDefinitivePosClientError(error)) {
        submittedRef.current = null;
        setHasPendingRetry(false);
        setPendingRetryIsCredit(false);
        savePosCart(params.orgId, { cart: params.cart, clientOfflineId: clientOfflineIdRef.current, draft: params.draft, submitted: null });
      }

      toast.error(apiErrorMessage(error));
    } finally {
      setIsBusy(false);
    }
  }

  return { isBusy, hasPendingRetry, pendingRetryIsCredit, checkout, clearSubmission };
}
