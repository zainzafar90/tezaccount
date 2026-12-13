import { minorStringToBigInt, minorToDecimalString, posCheckoutSchema, toMinor } from '@tezaccount/shared';
import type { TFunction } from 'i18next';
import { toast } from 'sonner';
import { isPosQuoteOutOfRange } from './pos-checkout-payload';
import {
  orderRevisionFingerprint, posOrderLockName, withCrossTabReviewLock,
  type PendingPosCashAdjustment, type PosOfflineQueue, type QueuedPosOrder,
} from './pos-offline-queue';
import { repriceQueuedOrder } from './pos-queue-review';

export async function runLockedOrderReview(params: {
  orgId: string;
  userId: string;
  id: string;
  queue: PosOfflineQueue;
  isSyncRunning: () => boolean;
  onRefresh: () => void;
  t: TFunction<'pos'>;
}): Promise<QueuedPosOrder | null> {
  const { value } = await withCrossTabReviewLock(posOrderLockName(params.orgId, params.userId, params.id), async () => {
    const item = params.queue.list().find((order) => order.clientOfflineId === params.id && (order.reviewPrices || Boolean(order.pendingAdjustment)));

    if (!item) {
      return null;
    }

    let currentFp = orderRevisionFingerprint(item);
    const isStillPending = () => {
      const live = params.queue.list().find((order) => order.clientOfflineId === params.id);

      return Boolean(!params.isSyncRunning() && live?.reviewPrices && orderRevisionFingerprint(live) === currentFp);
    };
    const persistOrder = (order: QueuedPosOrder, expectedFp: string): boolean => {
      const live = params.queue.list().find((o) => o.clientOfflineId === params.id);

      if (!live || orderRevisionFingerprint(live) !== expectedFp) {
        params.onRefresh();

        return false;
      }

      try {
        params.queue.enqueue(order);
        currentFp = orderRevisionFingerprint(order);
        params.onRefresh();

        return true;
      } catch {
        toast.error(params.t('attention.storageError'));

        return false;
      }
    };

    return confirmAndRepriceQueuedOrder(item, params.t, isStillPending, persistOrder);
  }, undefined, undefined, {
    kind: 'review',
    confirmStaleTakeover: () => window.confirm(params.t('attention.confirmTakeoverStaleLock', {
      defaultValue: 'Another tab started reviewing this order over a minute ago. Confirm that tab is closed before taking over.',
    })),
  });

  return value ?? null;
}

export async function confirmAndRepriceQueuedOrder(
  item: QueuedPosOrder,
  t: TFunction<'pos'>,
  isStillPending?: () => boolean,
  persistOrder?: (order: QueuedPosOrder, expectedFingerprint: string) => boolean
): Promise<QueuedPosOrder | null> {
  const persist = persistOrder ?? (() => true);
  let workingItem = item;
  let expectedFp = orderRevisionFingerprint(workingItem);

  if (item.pendingAdjustment) {
    const adj = item.pendingAdjustment;
    const completed = window.confirm(t('attention.recoverAdjustment', {
      action: adj.kind === 'collect' ? t('attention.adjustmentCollect') : t('attention.adjustmentRefund'),
      amount: adj.amountMajor,
      method: adj.paymentMode,
    }));

    if (isStillPending && !isStillPending()) {
      return null;
    }

    const recoveredMinor = completed ? adj.targetCollectedMinor : adj.priorCollectedMinor;
    const recovered: QueuedPosOrder = {
      ...item,
      revision: (item.revision ?? 0) + 1,
      originalCollectedMinor: recoveredMinor,
      pendingAdjustment: undefined,
      payload: { ...item.payload, tenderedMajor: minorToDecimalString(minorStringToBigInt(recoveredMinor)) },
    };

    if (!persist(recovered, expectedFp)) {
      return null;
    }

    workingItem = recovered;
    expectedFp = orderRevisionFingerprint(recovered);
  }

  const { revised, changes, tenderShortfall, tenderRefund, zeroTotalBlocked } = await repriceQueuedOrder(workingItem);

  if (isStillPending && !isStillPending()) {
    return null;
  }

  if (zeroTotalBlocked) {
    toast.error(t('attention.zeroTotalBlocked'));

    return null;
  }

  if (tenderShortfall && tenderShortfall.paymentMode !== 'cash') {
    toast.error(t('attention.nonCashShortfall', {
      method: tenderShortfall.paymentMode,
      current: tenderShortfall.currentMajor,
      required: tenderShortfall.requiredMajor,
    }));

    return null;
  }

  const candidateTender = tenderShortfall?.requiredMajor ?? tenderRefund?.requiredMajor ?? revised.payload.tenderedMajor;
  const candidatePayload = { ...revised.payload, tenderedMajor: candidateTender };

  if (
    isPosQuoteOutOfRange(candidatePayload.acceptedQuote, candidatePayload.tenderedMajor, candidatePayload.lines)
    || !posCheckoutSchema.safeParse(candidatePayload).success
  ) {
    toast.error(t('cart.invalidAmountHint'));

    return null;
  }

  const approved = window.confirm(t('attention.confirmPrices', { before: workingItem.summaryTotal, after: revised.summaryTotal, changes }));

  if (!approved || (isStillPending && !isStillPending())) {
    return null;
  }

  const priorMinor = workingItem.originalCollectedMinor ?? revised.originalCollectedMinor ?? '0';
  let nextRev = (workingItem.revision ?? 0) + 1;

  if (tenderShortfall || tenderRefund) {
    const requiredMajor = tenderShortfall ? tenderShortfall.requiredMajor : (tenderRefund?.requiredMajor ?? '0.00');
    const targetMinor = toMinor(requiredMajor).toString();
    const pendingAdj: PendingPosCashAdjustment = tenderShortfall
      ? {
        kind: 'collect',
        paymentMode: tenderShortfall.paymentMode,
        amountMajor: minorToDecimalString(toMinor(tenderShortfall.requiredMajor) - toMinor(tenderShortfall.currentMajor)),
        priorCollectedMinor: priorMinor,
        targetCollectedMinor: targetMinor,
      }
      : {
        kind: 'refund',
        paymentMode: tenderRefund?.paymentMode ?? revised.payload.paymentMode,
        amountMajor: tenderRefund?.refundMajor ?? '0.00',
        priorCollectedMinor: priorMinor,
        targetCollectedMinor: targetMinor,
      };
    const walOrder: QueuedPosOrder = { ...workingItem, revision: nextRev, pendingAdjustment: pendingAdj };

    /* Persist CAS write-ahead intent before requesting physical cash change */
    if (!persist(walOrder, expectedFp)) {
      return null;
    }

    expectedFp = orderRevisionFingerprint(walOrder);
    nextRev += 1;

    const cashOk = tenderShortfall
      ? window.confirm(t('attention.confirmCashTender', { current: tenderShortfall.currentMajor, required: tenderShortfall.requiredMajor }))
      : window.confirm(t('attention.confirmRefund', {
        method: tenderRefund?.paymentMode ?? revised.payload.paymentMode,
        collected: tenderRefund?.collectedMajor ?? '0.00',
        required: requiredMajor,
        refund: tenderRefund?.refundMajor ?? '0.00',
      }));

    if (!cashOk || (isStillPending && !isStillPending())) {
      persist({ ...workingItem, revision: nextRev, pendingAdjustment: undefined }, expectedFp);

      return null;
    }

    revised.payload = { ...revised.payload, tenderedMajor: requiredMajor };
    revised.originalCollectedMinor = targetMinor;
    revised.pendingAdjustment = undefined;
  }

  revised.revision = nextRev;

  if (!persist(revised, expectedFp)) {
    return null;
  }

  return revised;
}
