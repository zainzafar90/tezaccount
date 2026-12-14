import type { QueryClient } from '@tanstack/react-query';
import { minorStringToBigInt, minorToDecimalString, minorToNumber, toMinor } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { ApiHttpError, isActiveWorkspace } from '../../app/http-client';
import { beginWorkflow } from '../../app/workflow-events';
import { workspaceScope } from '../auth/auth.api';
import { sessionOptions } from '../auth/auth.queries';
import { fetchPosCustomerPrices, postPosCheckout, type PosReceiptDto } from './pos.api';
import { computePosCartTotals } from './pos-cart-totals';
import { orderRevisionFingerprint, posOrderLockName, withCrossTabReviewLock, type PosOfflineQueue, type QueuedPosOrder } from './pos-offline-queue';
import { applyCustomerPriceRates } from './use-pos-customer-prices';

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

type QueueSyncParams = { orgId: string; userId: string; reviewedId?: string; queue: PosOfflineQueue };

async function syncLockedQueuedOrder(params: QueueSyncParams & { clientOfflineId: string }): Promise<{ synced: number; failed: number; receipt: PosReceiptDto | null }> {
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

      params.queue.markFailed(live.clientOfflineId, apiErrorMessage(error), recovery.reviewPrices, recovery.stripOverridesOnReview, recovery.stripDiscountOnReview, expectedFp);
      outcome.failed = 1;
    }
  }, undefined, undefined, { kind: 'sync' });

  return outcome;
}

export interface PosSyncResult {
  synced: number; failed: number; lastReceipt: PosReceiptDto | null;
}

export async function hasCurrentPosSession(qc: QueryClient, orgId: string, userId: string) {
  /* Never reuse an earlier session check. */
  await qc.cancelQueries({ queryKey: sessionOptions.queryKey, exact: true });

  const session = await qc.fetchQuery({ ...sessionOptions, staleTime: 0, networkMode: 'always' }).catch(() => null);

  return Boolean(session?.organization && !session.organization.reviewAsOf && workspaceScope(session) === orgId && session.user.id === userId);
}

/* Mutates result so partial progress survives throws */
export async function syncPendingQueuedOrders(pending: QueuedPosOrder[], result: PosSyncResult, params: QueueSyncParams) {
  for (const item of pending) {
    if (!isActiveWorkspace(params.orgId)) {
      break;
    }

    if (item.reviewPrices || item.pendingAdjustment) {
      continue;
    }

    const step = await syncLockedQueuedOrder({ ...params, clientOfflineId: item.clientOfflineId });

    result.synced += step.synced;
    result.failed += step.failed;

    if (step.receipt) {
      result.lastReceipt = step.receipt;
    }
  }
}

export type QueuedTenderShortfall = { paymentMode: string; currentMajor: string; requiredMajor: string };
export type QueuedTenderRefund = { paymentMode: string; collectedMajor: string; requiredMajor: string; refundMajor: string };

export async function repriceQueuedOrder(order: QueuedPosOrder) {
  const { payload } = order;
  const { prices, priceListId } = await fetchPosCustomerPrices(payload.customerId ?? '', payload.lines.map((line) => line.productId), payload.priceListId);
  const stripOverrides = Boolean(order.stripOverridesOnReview);
  const stripDiscount = Boolean(order.stripDiscountOnReview);
  const cart = applyCustomerPriceRates(
    payload.lines.map((line) => ({
      productId: line.productId, qty: line.qty, name: line.productId, unitPrice: 0,
      ...(!stripOverrides && line.unitPriceMajor ? { customUnitPrice: line.unitPriceMajor } : {}),
    })),
    prices
  );
  const discountType = stripDiscount ? 'amount' : (payload.discountType ?? 'amount');
  const discountRaw = stripDiscount ? '' : String(payload.discountValue ?? '');
  const { quote, subtotal, discount, total, discountExceedsSubtotal } = computePosCartTotals(
    cart, discountType, discountRaw, payload.lines[0]?.taxRatePct ?? 0, priceListId
  );
  const lineChanges = quote.lines.map((line, index) => {
    const saved = payload.acceptedQuote?.lines[index]?.lineTotalMinor;
    const before = saved ? minorToDecimalString(minorStringToBigInt(saved)) + ' → ' : '';

    return `${cart[index]?.name} × ${cart[index]?.qty}    ${before}${minorToDecimalString(minorStringToBigInt(line.lineTotalMinor))}`;
  });
  let nextDiscountType = stripDiscount ? undefined : payload.discountType;
  let nextDiscountValue = stripDiscount ? undefined : payload.discountValue;

  if (stripDiscount && payload.discountValue) {
    lineChanges.push(`Discount    ${payload.discountValue} → 0`);
  } else if (discountExceedsSubtotal && payload.discountValue) {
    const clampedDiscount = minorToNumber(toMinor(subtotal));

    nextDiscountValue = clampedDiscount > 0 ? clampedDiscount : undefined;
    nextDiscountType = clampedDiscount > 0 ? 'amount' : undefined;
    lineChanges.push(`Discount    ${payload.discountValue} → ${discount.toFixed(2)}`);
  }

  const totalMinor = minorStringToBigInt(quote.totalMinor);
  const zeroTotalBlocked = payload.saleType !== 'credit' && totalMinor <= 0n;
  let tenderShortfall: QueuedTenderShortfall | null = null;
  let tenderRefund: QueuedTenderRefund | null = null;
  let preservedTenderMajor = payload.tenderedMajor;
  let originalCollectedMinor = order.originalCollectedMinor;

  if (payload.saleType !== 'credit') {
    const rawTender = payload.tenderedMajor?.trim() ?? '';
    const hasExplicitTender = rawTender.length > 0 && /^\d+(\.\d{1,4})?$/.test(rawTender);
    const originalQuoteMinor = payload.acceptedQuote ? minorStringToBigInt(payload.acceptedQuote.totalMinor) : toMinor(order.summaryTotal);
    const explicitMinor = hasExplicitTender ? toMinor(rawTender) : originalQuoteMinor;
    /* Preserve net collection across re-reviews */
    const initialCollectedMinor = explicitMinor < originalQuoteMinor ? explicitMinor : originalQuoteMinor;
    const netCollectedMinor = originalCollectedMinor !== undefined ? minorStringToBigInt(originalCollectedMinor) : initialCollectedMinor;

    originalCollectedMinor = netCollectedMinor.toString();

    if (netCollectedMinor < totalMinor) {
      tenderShortfall = { paymentMode: payload.paymentMode, currentMajor: minorToDecimalString(netCollectedMinor), requiredMajor: minorToDecimalString(totalMinor) };
      lineChanges.push(`Tender (${payload.paymentMode})    ${tenderShortfall.currentMajor} → ${tenderShortfall.requiredMajor}`);
    } else if (netCollectedMinor > totalMinor) {
      tenderRefund = {
        paymentMode: payload.paymentMode, collectedMajor: minorToDecimalString(netCollectedMinor),
        requiredMajor: minorToDecimalString(totalMinor), refundMajor: minorToDecimalString(netCollectedMinor - totalMinor),
      };
      preservedTenderMajor = tenderRefund.collectedMajor;
      lineChanges.push(`Refund (${payload.paymentMode})    ${tenderRefund.refundMajor}`);
    } else if (!hasExplicitTender) {
      preservedTenderMajor = minorToDecimalString(netCollectedMinor);
    }
  }

  const nextLines = stripOverrides ? payload.lines.map(({ unitPriceMajor: _omitted, ...rest }) => rest) : payload.lines;
  const revised: QueuedPosOrder = {
    clientOfflineId: order.clientOfflineId, branchId: order.branchId, queuedAt: order.queuedAt, summaryTotal: total, originalCollectedMinor,
    payload: {
      ...payload, tenderedMajor: preservedTenderMajor, lines: nextLines,
      discountType: nextDiscountType, discountValue: nextDiscountValue, acceptedQuote: quote,
    },
  };

  return { revised, changes: lineChanges.join('\n'), tenderShortfall, tenderRefund, zeroTotalBlocked };
}
