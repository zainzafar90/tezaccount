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

export function classifyPosSyncError(error: unknown, item: QueuedPosOrder) {
  const isStalePrice = error instanceof ApiHttpError && error.status === 412;
  const isPolicyPrice = error instanceof ApiHttpError && error.status === 403
    && error.apiCode === 'PRICE_OVERRIDE_FORBIDDEN'
    && item.payload.lines.some((line) => Boolean(line.unitPriceMajor));
  const isPolicyDiscount = error instanceof ApiHttpError && error.status === 403
    && error.apiCode === 'DISCOUNT_OVERRIDE_FORBIDDEN'
    && Boolean(item.payload.discountValue);

  return {
    reviewPrices: isStalePrice || isPolicyPrice || isPolicyDiscount,
    stripOverridesOnReview: isPolicyPrice,
    stripDiscountOnReview: isPolicyDiscount,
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
  let tenderShortfall: QueuedTenderShortfall | null = null;

  if (payload.saleType !== 'credit') {
    const rawTender = payload.tenderedMajor?.trim() ?? '';
    let collectedMinor: bigint | null = null;

    if (rawTender.length > 0 && /^\d+(\.\d{1,4})?$/.test(rawTender)) {
      collectedMinor = toMinor(rawTender);
    } else if (payload.paymentMode !== 'cash') {
      collectedMinor = payload.acceptedQuote
        ? minorStringToBigInt(payload.acceptedQuote.totalMinor)
        : toMinor(order.summaryTotal);
    }

    if (collectedMinor !== null && collectedMinor < totalMinor) {
      tenderShortfall = {
        paymentMode: payload.paymentMode,
        currentMajor: minorToDecimalString(collectedMinor),
        requiredMajor: minorToDecimalString(totalMinor),
      };
      lineChanges.push(`Tender (${payload.paymentMode})    ${tenderShortfall.currentMajor} → ${tenderShortfall.requiredMajor}`);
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
    payload: {
      ...payload,
      lines: nextLines,
      discountType: nextDiscountType,
      discountValue: nextDiscountValue,
      acceptedQuote: quote,
    },
  };

  return { revised, changes: lineChanges.join('\n'), tenderShortfall };
}

export async function confirmAndRepriceQueuedOrder(
  item: QueuedPosOrder,
  t: TFunction<'pos'>
): Promise<QueuedPosOrder | null> {
  const { revised, changes, tenderShortfall } = await repriceQueuedOrder(item);

  if (tenderShortfall && tenderShortfall.paymentMode !== 'cash') {
    toast.error(t('attention.nonCashShortfall', {
      method: tenderShortfall.paymentMode,
      current: tenderShortfall.currentMajor,
      required: tenderShortfall.requiredMajor,
    }));

    return null;
  }

  const approved = window.confirm(t('attention.confirmPrices', { before: item.summaryTotal, after: revised.summaryTotal, changes }));

  if (!approved) {
    return null;
  }

  if (tenderShortfall) {
    const cashConfirmed = window.confirm(t('attention.confirmCashTender', {
      current: tenderShortfall.currentMajor,
      required: tenderShortfall.requiredMajor,
    }));

    if (!cashConfirmed) {
      return null;
    }

    revised.payload = { ...revised.payload, tenderedMajor: tenderShortfall.requiredMajor };
  }

  return revised;
}
