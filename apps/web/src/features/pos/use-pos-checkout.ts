import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { posCheckoutSchema, type PosQuote } from '@tezaccount/shared';
import { ApiHttpError, isActiveWorkspace } from '../../app/http-client';
import { apiErrorMessage } from '../../app/api-error-message';
import { invalidateLedgerQueries, refreshPosProductsCache } from '../../app/query-keys';
import { beginWorkflow } from '../../app/workflow-events';
import { postPosCheckout, type PosReceiptDto } from './pos.api';
import type { PosCartLine, PosLineDraft } from './pos-cart-lines';
import { newSaleDraft, reuseOrCreateClientOfflineId, savePosCart, type PosCheckoutDraft, type SubmittedPosSale } from './pos-cart-storage';
import { buildPosCheckoutPayload, freezeSubmittedSale, isDefinitivePosClientError, offlineEnqueueErrorKey, shouldShowPosPendingRetry } from './pos-checkout-payload';
import { validateNewPosCheckoutDraft } from './pos-checkout-validation';
import type { QueuedPosOrder } from './pos-offline-queue';

export interface UsePosCheckoutParams {
  orgId: string; userId: string; today: string; initialClientOfflineId: string | null; initialSubmitted: SubmittedPosSale | null;
  cart: PosCartLine[]; lineDrafts?: Record<string, PosLineDraft>; cartTotal: number; quote: PosQuote;
  pricingState: 'loading' | 'unavailable' | 'ready'; hasPendingLineEdit?: boolean; canOverridePrice?: boolean; discountExceedsSubtotal?: boolean;
  draft: PosCheckoutDraft; activeBankCode: string; postingBranchId: string | null;
  overrideCreditLimit: boolean; isNamedCustomer: boolean; isOffline: boolean;
  onEnqueueOffline: (order: QueuedPosOrder) => Promise<void> | void; onReceipt: (receipt: PosReceiptDto) => void; onResetCart: () => void;
}

export function usePosCheckout(params: UsePosCheckoutParams) {
  const { t } = useTranslation('pos');
  const qc = useQueryClient();
  const cartOrgRef = useRef(params.orgId);
  const clientOfflineIdRef = useRef<string | null>(params.initialClientOfflineId);
  const submittedRef = useRef<SubmittedPosSale | null>(params.initialSubmitted);
  const inFlightRef = useRef(false);
  const [submitted, setSubmitted] = useState<SubmittedPosSale | null>(() => params.initialSubmitted);
  const [isBusy, setIsBusy] = useState(false);
  const hasPendingRetry = shouldShowPosPendingRetry(submitted, isBusy);
  const pendingRetryIsCredit = hasPendingRetry && submitted?.payload.saleType === 'credit';

  function persistCart(clientOfflineId: string | null, submitted: SubmittedPosSale | null, empty = false) {
    const drafts = !empty && params.lineDrafts && Object.keys(params.lineDrafts).length > 0 ? params.lineDrafts : undefined;

    savePosCart(params.orgId, {
      cart: empty ? [] : params.cart, ...(drafts ? { lineDrafts: drafts } : {}),
      clientOfflineId, draft: empty ? newSaleDraft(params.draft) : params.draft, submitted,
    });
  }

  useEffect(() => {
    if (params.orgId !== cartOrgRef.current) {
      return;
    }

    const drafts = params.lineDrafts && Object.keys(params.lineDrafts).length > 0 ? params.lineDrafts : undefined;

    savePosCart(params.orgId, {
      cart: params.cart, ...(drafts ? { lineDrafts: drafts } : {}),
      clientOfflineId: clientOfflineIdRef.current, draft: params.draft, submitted: submittedRef.current,
    });
  }, [params.orgId, params.cart, params.lineDrafts, params.draft]);

  function clearSubmission() {
    clientOfflineIdRef.current = null;
    submittedRef.current = null;
    setSubmitted(null);
  }

  async function checkout() {
    if (inFlightRef.current) {
      return;
    }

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
      const validationError = validateNewPosCheckoutDraft(params);

      if (validationError) {
        return blocked(t(validationError));
      }
    } else if (pendingPayload.saleType === 'credit' && params.isOffline) {
      return blocked(t('page.toast.creditOfflineBlocked'));
    }

    const clientOfflineId = reuseOrCreateClientOfflineId(clientOfflineIdRef.current);
    const sale = freezeSubmittedSale(submittedRef.current, () => ({
      payload: buildPosCheckoutPayload(
        { ...params.draft, bankAccountCode: params.activeBankCode }, params.cart, params.today,
        clientOfflineId, params.overrideCreditLimit, params.quote, params.isOffline
      ),
      summaryTotal: params.cartTotal,
    }), params.postingBranchId);

    if (params.isOffline) {
      const blockKey = offlineEnqueueErrorKey(sale.payload, sale.summaryTotal);

      if (blockKey) {
        return blocked(t(blockKey));
      }

      if (!params.userId) {
        return blocked(t('page.toast.queueUnavailable'));
      }

      const previousSubmitted = submittedRef.current;

      /* Persist offline key before enqueue, then clear */
      clientOfflineIdRef.current = clientOfflineId;
      inFlightRef.current = true;
      setIsBusy(true);
      persistCart(clientOfflineId, sale);

      try {
        await params.onEnqueueOffline({ clientOfflineId, queuedAt: new Date().toISOString(), payload: sale.payload, summaryTotal: sale.summaryTotal, branchId: sale.branchId });
      } catch {
        clientOfflineIdRef.current = clientOfflineId;
        submittedRef.current = previousSubmitted;
        persistCart(clientOfflineId, previousSubmitted);

        return blocked(t('attention.storageError'));
      } finally {
        inFlightRef.current = false;
        setIsBusy(false);
      }

      persistCart(null, null, true);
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
    setSubmitted(sale);
    persistCart(clientOfflineId, sale);

    inFlightRef.current = true;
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
      } else if (error instanceof ApiHttpError && error.apiCode === 'INSUFFICIENT_STOCK') {
        refreshPosProductsCache(qc);
      }

      if (isDefinitivePosClientError(error, Boolean(sale.ambiguous))) {
        const keptId = sale.ambiguous ? null : clientOfflineIdRef.current;

        clearSubmission();
        clientOfflineIdRef.current = keptId;
        persistCart(keptId, null);
      } else {
        submittedRef.current = { ...sale, ambiguous: true };
        setSubmitted(submittedRef.current);
        persistCart(clientOfflineId, submittedRef.current);
      }

      toast.error(apiErrorMessage(error));
    } finally {
      inFlightRef.current = false;
      setIsBusy(false);
    }
  }

  return { isBusy, isLocked: isBusy || hasPendingRetry, hasPendingRetry, pendingRetryIsCredit, checkout, clearSubmission };
}
