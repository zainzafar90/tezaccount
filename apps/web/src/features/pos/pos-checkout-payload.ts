import { isWithinPgBigIntMinor, minorStringToBigInt, minorToNumber, posCheckoutSchema, toMinor, type PosQuote } from '@tezaccount/shared';
import { ApiHttpError } from '../../app/http-client';
import { toPriceListOverride } from '../sales/sales-preview.api';
import type { PosCheckoutPayload } from './pos.api';
import type { PosCartLine } from './pos-cart-panel';
import type { PosCheckoutDraft, SubmittedPosSale } from './pos-cart-storage';
import { parsePosDiscountInput } from './pos-cart-totals';

const VALID_TENDER_RE = /^\d+(\.\d{1,4})?$/;
const ZERO_TENDER_RE = /^0+(\.0+)?$/;
const POST_IDEMPOTENCY_POS_CODES = new Set([
  'POS_QUOTE_CHANGED', 'INSUFFICIENT_STOCK', 'CREDIT_LIMIT_EXCEEDED', 'CREDIT_LIMIT_NOT_SET',
  'DISCOUNT_OVERRIDE_FORBIDDEN', 'PRICE_OVERRIDE_FORBIDDEN', 'PRICE_AND_DISCOUNT_OVERRIDE_FORBIDDEN',
  'DISCOUNT_EXCEEDS_SUBTOTAL', 'ZERO_TOTAL_PAID', 'TENDER_SHORTFALL',
  'CREDIT_CUSTOMER_REQUIRED', 'CREDIT_FULL_TENDER', 'FOREIGN_SALES_UNSUPPORTED',
]);

export function isInvalidPosTender(value: string): boolean {
  const trimmed = value.trim();

  return trimmed.length > 0 && !VALID_TENDER_RE.test(trimmed);
}

export function parsePosTendered(value: string): number {
  const trimmed = value.trim();

  if (!trimmed || !VALID_TENDER_RE.test(trimmed)) {
    return 0;
  }

  const parsed = Number(trimmed);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function isDefinitivePosClientError(error: unknown, ambiguous = false): boolean {
  if (!(error instanceof ApiHttpError)) {
    return false;
  }

  const provenPostIdempotency = error.status === 412 || (Boolean(error.apiCode) && POST_IDEMPOTENCY_POS_CODES.has(error.apiCode ?? ''));

  if (ambiguous) {
    return provenPostIdempotency;
  }

  if (error.status === 409) {
    return provenPostIdempotency;
  }

  return error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
}

export function buildPosCheckoutPayload(
  draft: PosCheckoutDraft,
  cart: PosCartLine[],
  saleDate: string,
  clientOfflineId: string,
  overrideCreditLimit = false,
  acceptedQuote?: PosQuote,
  capturedOffline = false
): PosCheckoutPayload {
  const parsedDisc = parsePosDiscountInput(draft.discountType, draft.discountValue);
  const discount = draft.discountType === 'pct' ? parsedDisc.pctValue : minorToNumber(parsedDisc.flatMinor);
  const isCredit = draft.saleType === 'credit';
  const trimmedTender = draft.tendered.trim();
  const isExplicitZero = trimmedTender.length === 0 || ZERO_TENDER_RE.test(trimmedTender);
  let tenderedMajor: string | undefined = trimmedTender || undefined;
  let bankAccountCode: string | undefined = draft.bankAccountCode || undefined;

  if (isCredit) {
    /* Pass malformed non-empty strings through so server rejects instead of silently dropping to 0 */
    tenderedMajor = isExplicitZero ? undefined : trimmedTender;
    bankAccountCode = isExplicitZero ? undefined : (draft.bankAccountCode || undefined);
  }

  const trimmedNotes = draft.notes?.trim() || undefined;
  const priceListOverride = toPriceListOverride(draft.priceListId ?? '');

  return {
    customerId: draft.customerId || undefined,
    ...(priceListOverride !== undefined ? { priceListId: priceListOverride } : {}),
    saleDate,
    ...(isCredit ? { saleType: 'credit' as const } : {}),
    ...(isCredit && overrideCreditLimit ? { overrideCreditLimit: true } : {}),
    paymentMode: draft.paymentMode,
    bankAccountCode,
    tenderedMajor,
    discountType: discount > 0 ? draft.discountType : undefined,
    discountValue: discount > 0 ? discount : undefined,
    ...(trimmedNotes ? { notes: trimmedNotes } : {}),
    clientOfflineId,
    ...(acceptedQuote ? { acceptedQuote } : {}),
    ...(capturedOffline && !isCredit ? { capturedOffline: true as const } : {}),
    lines: cart.map((c) => ({
      productId: c.productId,
      qty: c.qty,
      taxRatePct: draft.taxRatePct,
      ...(c.customUnitPrice && /^\d+(\.\d{1,4})?$/.test(c.customUnitPrice) ? { unitPriceMajor: c.customUnitPrice } : {}),
    })),
  };
}

export function freezeSubmittedSale(
  existing: SubmittedPosSale | null,
  build: () => Omit<SubmittedPosSale, 'branchId'>,
  activeBranchId: string | null
): SubmittedPosSale {
  return existing ?? { ...build(), branchId: activeBranchId };
}

export function isPosQuoteOutOfRange(
  quote: PosQuote | undefined,
  tenderedMajor?: string,
  lines?: ReadonlyArray<{ qty: number }>
): boolean {
  if (tenderedMajor) {
    const trimmed = tenderedMajor.trim();

    if (trimmed && (!VALID_TENDER_RE.test(trimmed) || !isWithinPgBigIntMinor(toMinor(trimmed)))) {
      return true;
    }
  }

  if (!quote) {
    return false;
  }

  if (!isWithinPgBigIntMinor(minorStringToBigInt(quote.totalMinor))) {
    return true;
  }

  let aggregateGrossMinor = 0n;

  for (let idx = 0; idx < quote.lines.length; idx += 1) {
    const line = quote.lines[idx];

    if (!line) {
      continue;
    }

    const unitMinor = minorStringToBigInt(line.unitPriceMinor);
    const discountMinor = minorStringToBigInt(line.discountMinor);
    const lineTotalMinor = minorStringToBigInt(line.lineTotalMinor);

    if (!isWithinPgBigIntMinor(unitMinor) || !isWithinPgBigIntMinor(discountMinor) || !isWithinPgBigIntMinor(lineTotalMinor)) {
      return true;
    }

    const qty = lines?.[idx]?.qty;

    if (qty !== undefined && Number.isFinite(qty) && qty > 0) {
      const grossMinor = (unitMinor * toMinor(qty, 4) + 5_000n) / 10_000n;

      aggregateGrossMinor += grossMinor;

      if (!isWithinPgBigIntMinor(grossMinor) || !isWithinPgBigIntMinor(aggregateGrossMinor)) {
        return true;
      }
    }
  }

  return false;
}

export function offlineEnqueueErrorKey(
  payload: PosCheckoutPayload,
  summaryTotal: number
): 'page.toast.creditOfflineBlocked' | 'cart.zeroTotalPaidBlocked' | 'cart.invalidAmountHint' | null {
  if (payload.saleType === 'credit') {
    return 'page.toast.creditOfflineBlocked';
  }

  if (isPosQuoteOutOfRange(payload.acceptedQuote, payload.tenderedMajor, payload.lines)) {
    return 'cart.invalidAmountHint';
  }

  for (const line of payload.lines) {
    if (line.unitPriceMajor !== undefined) {
      if (!VALID_TENDER_RE.test(line.unitPriceMajor) || !isWithinPgBigIntMinor(toMinor(line.unitPriceMajor))) {
        return 'cart.invalidAmountHint';
      }
    }
  }

  if (!payload.acceptedQuote && (!Number.isFinite(summaryTotal) || summaryTotal > 90_000_000_000_000)) {
    return 'cart.invalidAmountHint';
  }

  const totalMinor = payload.acceptedQuote ? minorStringToBigInt(payload.acceptedQuote.totalMinor) : toMinor(summaryTotal);

  if (totalMinor <= 0n || !isWithinPgBigIntMinor(totalMinor)) {
    return 'cart.zeroTotalPaidBlocked';
  }

  const rawTender = payload.tenderedMajor?.trim() ?? '';

  if (rawTender) {
    if (!VALID_TENDER_RE.test(rawTender) || toMinor(rawTender) < totalMinor) {
      return 'cart.invalidAmountHint';
    }
  }

  if (!posCheckoutSchema.safeParse(payload).success) {
    return 'cart.invalidAmountHint';
  }

  return null;
}
