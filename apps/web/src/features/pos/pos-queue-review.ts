import { apiErrorMessage } from '../../app/api-error-message';
import { ApiHttpError } from '../../app/http-client';
import { beginWorkflow } from '../../app/workflow-events';
import { postPosCheckout, type PosReceiptDto } from './pos.api';
import {
  orderRevisionFingerprint, posOrderLockName, withCrossTabReviewLock,
  type PosOfflineQueue, type QueuedPosOrder,
} from './pos-offline-queue';

export { confirmAndRepriceQueuedOrder } from './pos-queue-confirm';
export { repriceQueuedOrder, type QueuedTenderRefund, type QueuedTenderShortfall } from './pos-queue-reprice';

export function classifyPosSyncError(error: unknown, item: QueuedPosOrder) {
  const isStalePrice = error instanceof ApiHttpError && error.status === 412;
  const hasOverrides = item.payload.lines.some((line) => Boolean(line.unitPriceMajor));
  const hasDiscount = Boolean(item.payload.discountValue);
  const isPolicyBoth = error instanceof ApiHttpError && error.status === 403 && error.apiCode === 'PRICE_AND_DISCOUNT_OVERRIDE_FORBIDDEN';
  const isPolicyPrice = hasOverrides && (isPolicyBoth || (error instanceof ApiHttpError && error.status === 403 && error.apiCode === 'PRICE_OVERRIDE_FORBIDDEN'));
  const isPolicyDiscount = hasDiscount && (isPolicyBoth || (error instanceof ApiHttpError && error.status === 403 && error.apiCode === 'DISCOUNT_OVERRIDE_FORBIDDEN'));
  const isExcessDiscount = hasDiscount && error instanceof ApiHttpError && error.status === 400 && error.apiCode === 'DISCOUNT_EXCEEDS_SUBTOTAL';

  return {
    reviewPrices: isStalePrice || isPolicyPrice || isPolicyDiscount || isExcessDiscount,
    stripOverridesOnReview: isPolicyPrice,
    stripDiscountOnReview: isPolicyDiscount || isExcessDiscount,
  };
}

export async function syncLockedQueuedOrder(params: {
  orgId: string;
  userId: string;
  clientOfflineId: string;
  reviewedId?: string;
  queue: PosOfflineQueue;
}): Promise<{ synced: number; failed: number; receipt: PosReceiptDto | null }> {
  const outcome = { synced: 0, failed: 0, receipt: null as PosReceiptDto | null };

  await withCrossTabReviewLock(posOrderLockName(params.orgId, params.userId, params.clientOfflineId), async () => {
    const live = params.queue.list().find((o) => o.clientOfflineId === params.clientOfflineId);

    if (!live || live.reviewPrices || live.pendingAdjustment) {
      return;
    }

    const expectedFp = orderRevisionFingerprint(live);
    const finish = beginWorkflow({ workflow: 'pos_sync', retry: live.failedMessage !== undefined || live.clientOfflineId === params.reviewedId });

    try {
      const res = await postPosCheckout(live.payload, live.branchId ?? null, live.summaryTotal);

      params.queue.removeIfMatch(live.clientOfflineId, expectedFp);
      finish('success');
      outcome.synced = 1;
      outcome.receipt = res.receipt;
    } catch (error) {
      finish('failure');
      const recovery = classifyPosSyncError(error, live);

      params.queue.markFailed(
        live.clientOfflineId, apiErrorMessage(error), recovery.reviewPrices,
        recovery.stripOverridesOnReview, recovery.stripDiscountOnReview, expectedFp
      );
      outcome.failed = 1;
    }
  }, undefined, undefined, { kind: 'sync' });

  return outcome;
}
