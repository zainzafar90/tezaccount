import { describe, expect, it } from 'vitest';
import type { CartLine } from './pos-cart';
import { buildCheckoutPayload } from './pos-checkout-payload';
import {
  createPendingCreditSubmission,
  markPendingAmbiguous,
  pendingCreditSchema,
  pendingToSyncedSale,
  shouldShowPendingCreditBanner,
} from './pos-credit-idempotency';
import { priceCart } from './pos-quote';

const PRODUCT_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const CUSTOMER_ID = '1f8fad5b-d9cb-469f-a165-70867728950e';
const lines: CartLine[] = [{ productId: PRODUCT_ID, name: 'Panel A', unitPriceMinor: '45000', itemDiscountBps: 0, qty: 2 }];

describe('pending credit submission state', () => {
  it('freezes the full checkout payload, marks ambiguity on timeout, and converts cleanly to a synced sale', () => {
    const priced = priceCart(lines);
    const payload = buildCheckoutPayload({
      saleType: 'credit',
      customerId: CUSTOMER_ID,
      lines,
      quote: priced.quote,
      paidNowMinor: 20_000n,
      saleDate: '2026-12-18',
      clientOfflineId: 'mobile-credit-frozen',
    });
    const pending = createPendingCreditSubmission({
      id: 'mobile-credit-frozen',
      createdAt: 1000,
      payload,
      lines,
      totalMinor: priced.quote.totalMinor,
      tenderedMinor: '20000',
      customerName: 'Noori Lab',
      priceListName: 'Wholesale',
    });

    expect(pending.ambiguous).toBe(false);
    expect(pending.payload.lines[0]?.qty).toBe(2);

    const ambiguous = markPendingAmbiguous(pending);
    const roundTripped = pendingCreditSchema.parse(JSON.parse(JSON.stringify(ambiguous)));

    expect(roundTripped.ambiguous).toBe(true);
    expect(roundTripped.payload.clientOfflineId).toBe('mobile-credit-frozen');
    expect(pendingToSyncedSale(roundTripped)).toMatchObject({
      id: 'mobile-credit-frozen',
      customerName: 'Noori Lab',
      priceListName: 'Wholesale',
      saleType: 'credit',
      tenderedMinor: '20000',
    });
  });

  it('never shows the retry banner during a normal fresh credit submission and shows it on timeout, retry, or crash recovery', () => {
    expect(shouldShowPendingCreditBanner(null, false)).toBe(false);
    expect(shouldShowPendingCreditBanner(null, true)).toBe(false);
    expect(shouldShowPendingCreditBanner({ ambiguous: false }, true)).toBe(false);
    expect(shouldShowPendingCreditBanner({ ambiguous: true }, false)).toBe(true);
    expect(shouldShowPendingCreditBanner({ ambiguous: true }, true)).toBe(true);
    expect(shouldShowPendingCreditBanner({ ambiguous: false }, false)).toBe(true);
  });
});
