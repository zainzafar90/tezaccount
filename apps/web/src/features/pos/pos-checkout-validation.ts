import { minorStringToBigInt, toMinor, type PosQuote } from '@tezaccount/shared';
import type { PosCartLine } from './pos-cart-panel';
import type { PosCheckoutDraft } from './pos-cart-storage';
import { parsePosDiscountInput } from './pos-cart-totals';
import { isInvalidPosTender, isPosQuoteOutOfRange } from './pos-checkout-payload';

export interface PosCheckoutDraftValidationInput {
  cart: PosCartLine[];
  quote: PosQuote;
  draft: PosCheckoutDraft;
  pricingState: 'loading' | 'unavailable' | 'ready';
  hasPendingLineEdit?: boolean;
  canOverridePrice?: boolean;
  discountExceedsSubtotal?: boolean;
  isNamedCustomer: boolean;
  isOffline: boolean;
}

export type PosCheckoutValidationErrorKey =
  | 'rapid.finishEditingLine'
  | 'cart.pricesUnavailable'
  | 'cart.invalidAmountHint'
  | 'cart.zeroTotalPaidBlocked'
  | 'cart.checkingPrices'
  | 'cart.creditCustomerRequired'
  | 'page.toast.creditOfflineBlocked'
  | 'cart.creditFullAmountHint';

export function validateNewPosCheckoutDraft(input: PosCheckoutDraftValidationInput): PosCheckoutValidationErrorKey | null {
  if (input.hasPendingLineEdit) {
    return 'rapid.finishEditingLine';
  }

  if (input.canOverridePrice === false && input.cart.some((line) => Boolean(line.customUnitPrice))) {
    return 'cart.pricesUnavailable';
  }

  if (input.discountExceedsSubtotal || !parsePosDiscountInput(input.draft.discountType, input.draft.discountValue).valid) {
    return 'cart.invalidAmountHint';
  }

  if (input.draft.saleType !== 'credit' && minorStringToBigInt(input.quote.totalMinor) <= 0n) {
    return 'cart.zeroTotalPaidBlocked';
  }

  if (input.pricingState !== 'ready') {
    return input.pricingState === 'loading' ? 'cart.checkingPrices' : 'cart.pricesUnavailable';
  }

  if (isInvalidPosTender(input.draft.tendered) || isPosQuoteOutOfRange(input.quote, input.draft.tendered, input.cart)) {
    return 'cart.invalidAmountHint';
  }

  const trimmedTender = input.draft.tendered.trim();
  const quoteTotalMinor = minorStringToBigInt(input.quote.totalMinor);
  const tenderedMinor = trimmedTender ? toMinor(trimmedTender) : 0n;

  if (input.isOffline && input.draft.saleType !== 'credit' && trimmedTender && tenderedMinor < quoteTotalMinor) {
    return 'cart.invalidAmountHint';
  }

  if (input.draft.saleType === 'credit' && !input.isNamedCustomer) {
    return 'cart.creditCustomerRequired';
  }

  if (input.draft.saleType === 'credit' && input.isOffline) {
    return 'page.toast.creditOfflineBlocked';
  }

  if (input.draft.saleType === 'credit' && quoteTotalMinor > 0n && tenderedMinor >= quoteTotalMinor) {
    return 'cart.creditFullAmountHint';
  }

  return null;
}
