import { minorStringToBigInt, minorToDecimalString, toMinor } from '@tezaccount/shared';
import { fetchPosCustomerPrices } from './pos.api';
import { computePosCartTotals } from './pos-cart-totals';
import type { QueuedPosOrder } from './pos-offline-queue';
import { applyCustomerPriceRates } from './use-pos-customer-prices';

export async function repriceQueuedOrder(order: QueuedPosOrder) {
  const { payload } = order;
  const { prices, priceListId } = await fetchPosCustomerPrices(
    payload.customerId ?? '',
    payload.lines.map((line) => line.productId),
    payload.priceListId
  );
  const stripOverrides = Boolean(order.stripOverridesOnReview);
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
  const { quote, total } = computePosCartTotals(
    cart, payload.discountType ?? 'amount', String(payload.discountValue ?? ''), payload.lines[0]?.taxRatePct ?? 0, priceListId
  );
  const lineChanges = quote.lines.map((line, index) => {
    const saved = payload.acceptedQuote?.lines[index]?.lineTotalMinor;
    const before = saved ? minorToDecimalString(minorStringToBigInt(saved)) + ' → ' : '';

    return `${cart[index]?.name} × ${cart[index]?.qty}    ${before}${minorToDecimalString(minorStringToBigInt(line.lineTotalMinor))}`;
  });
  const totalMinor = minorStringToBigInt(quote.totalMinor);
  let nextTender = payload.tenderedMajor;

  if (payload.saleType !== 'credit' && payload.tenderedMajor && /^\d+(\.\d{1,4})?$/.test(payload.tenderedMajor.trim())) {
    const tenderedMinor = toMinor(payload.tenderedMajor.trim());

    if (tenderedMinor < totalMinor) {
      nextTender = minorToDecimalString(totalMinor);
      lineChanges.push(`Cash tendered    ${minorToDecimalString(tenderedMinor)} → ${nextTender}`);
    }
  }

  const changes = lineChanges.join('\n');
  const nextLines = stripOverrides
    ? payload.lines.map(({ unitPriceMajor: _omitted, ...rest }) => rest)
    : payload.lines;
  const revised: QueuedPosOrder = {
    clientOfflineId: order.clientOfflineId,
    branchId: order.branchId,
    queuedAt: order.queuedAt,
    summaryTotal: total,
    payload: { ...payload, lines: nextLines, ...(nextTender !== undefined ? { tenderedMajor: nextTender } : {}), acceptedQuote: quote },
  };

  return { revised, changes };
}
