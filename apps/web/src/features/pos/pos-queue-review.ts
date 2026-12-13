import { minorStringToBigInt, minorToDecimalString, minorToNumber, toMinor } from '@tezaccount/shared';
import type { TFunction } from 'i18next';
import { toast } from 'sonner';
import { ApiHttpError } from '../../app/http-client';
import { fetchPosCustomerPrices } from './pos.api';
import { computePosCartTotals } from './pos-cart-totals';
import type { QueuedPosOrder } from './pos-offline-queue';
import { applyCustomerPriceRates } from './use-pos-customer-prices';

export interface QueuedTenderShortfall {
  paymentMode: string;
  currentMajor: string;
  requiredMajor: string;
}

export interface QueuedTenderRefund {
  paymentMode: string;
  collectedMajor: string;
  requiredMajor: string;
  refundMajor: string;
}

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

export async function repriceQueuedOrder(order: QueuedPosOrder) {
  const { payload } = order;
  const { prices, priceListId } = await fetchPosCustomerPrices(
    payload.customerId ?? '',
    payload.lines.map((line) => line.productId),
    payload.priceListId
  );
  const stripOverrides = Boolean(order.stripOverridesOnReview);
  const stripDiscount = Boolean(order.stripDiscountOnReview);
  const cart = applyCustomerPriceRates(
    payload.lines.map((line) => ({
      productId: line.productId,
      qty: line.qty,
      name: line.productId,
      unitPrice: 0,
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
    const originalQuoteMinor = payload.acceptedQuote
      ? minorStringToBigInt(payload.acceptedQuote.totalMinor)
      : toMinor(order.summaryTotal);
    const explicitMinor = hasExplicitTender ? toMinor(rawTender) : originalQuoteMinor;
    /* Original change was already returned; preserve original net collection across re-reviews */
    const initialCollectedMinor = explicitMinor < originalQuoteMinor ? explicitMinor : originalQuoteMinor;
    const netCollectedMinor = originalCollectedMinor !== undefined
      ? minorStringToBigInt(originalCollectedMinor)
      : initialCollectedMinor;

    originalCollectedMinor = netCollectedMinor.toString();

    if (netCollectedMinor < totalMinor) {
      tenderShortfall = {
        paymentMode: payload.paymentMode,
        currentMajor: minorToDecimalString(netCollectedMinor),
        requiredMajor: minorToDecimalString(totalMinor),
      };
      lineChanges.push(`Tender (${payload.paymentMode})    ${tenderShortfall.currentMajor} → ${tenderShortfall.requiredMajor}`);
    } else if (netCollectedMinor > totalMinor) {
      tenderRefund = {
        paymentMode: payload.paymentMode,
        collectedMajor: minorToDecimalString(netCollectedMinor),
        requiredMajor: minorToDecimalString(totalMinor),
        refundMajor: minorToDecimalString(netCollectedMinor - totalMinor),
      };
      preservedTenderMajor = tenderRefund.collectedMajor;
      lineChanges.push(`Refund (${payload.paymentMode})    ${tenderRefund.refundMajor}`);
    } else if (!hasExplicitTender) {
      preservedTenderMajor = minorToDecimalString(netCollectedMinor);
    }
  }

  const nextLines = stripOverrides
    ? payload.lines.map(({ unitPriceMajor: _omitted, ...rest }) => rest)
    : payload.lines;
  const revised: QueuedPosOrder = {
    clientOfflineId: order.clientOfflineId,
    branchId: order.branchId,
    queuedAt: order.queuedAt,
    summaryTotal: total,
    originalCollectedMinor,
    payload: {
      ...payload,
      tenderedMajor: preservedTenderMajor,
      lines: nextLines,
      discountType: nextDiscountType,
      discountValue: nextDiscountValue,
      acceptedQuote: quote,
    },
  };

  return { revised, changes: lineChanges.join('\n'), tenderShortfall, tenderRefund, zeroTotalBlocked };
}

export async function confirmAndRepriceQueuedOrder(
  item: QueuedPosOrder,
  t: TFunction<'pos'>,
  isStillPending?: () => boolean
): Promise<QueuedPosOrder | null> {
  const { revised, changes, tenderShortfall, tenderRefund, zeroTotalBlocked } = await repriceQueuedOrder(item);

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

  const approved = window.confirm(t('attention.confirmPrices', { before: item.summaryTotal, after: revised.summaryTotal, changes }));

  if (!approved || (isStillPending && !isStillPending())) {
    return null;
  }

  if (tenderShortfall) {
    const cashConfirmed = window.confirm(t('attention.confirmCashTender', {
      current: tenderShortfall.currentMajor,
      required: tenderShortfall.requiredMajor,
    }));

    if (!cashConfirmed || (isStillPending && !isStillPending())) {
      return null;
    }

    revised.payload = { ...revised.payload, tenderedMajor: tenderShortfall.requiredMajor };
    revised.originalCollectedMinor = toMinor(tenderShortfall.requiredMajor).toString();
  }

  if (tenderRefund) {
    const refundConfirmed = window.confirm(t('attention.confirmRefund', {
      method: tenderRefund.paymentMode,
      collected: tenderRefund.collectedMajor,
      required: tenderRefund.requiredMajor,
      refund: tenderRefund.refundMajor,
    }));

    if (!refundConfirmed || (isStillPending && !isStillPending())) {
      return null;
    }

    /* Refund confirmed: net till balance drops to the revised total */
    revised.payload = { ...revised.payload, tenderedMajor: tenderRefund.requiredMajor };
    revised.originalCollectedMinor = toMinor(tenderRefund.requiredMajor).toString();
  }

  return revised;
}
