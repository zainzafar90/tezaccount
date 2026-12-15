import { describe, expect, it } from 'vitest';
import type { CartLine } from './pos-cart';
import { buildCheckoutPayload, localIsoDate } from './pos-checkout-payload';
import { priceCart } from './pos-quote';

const PRODUCT_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const lines: CartLine[] = [{ productId: PRODUCT_ID, name: 'LED Bulb', unitPriceMinor: '45000', itemDiscountBps: 0, qty: 2 }];

function build(overrides: { tenderedMinor?: bigint; capturedOffline?: boolean; clientOfflineId?: string } = {}) {
  return buildCheckoutPayload({
    lines,
    quote: priceCart(lines).quote,
    tenderedMinor: overrides.tenderedMinor ?? 100_000n,
    saleDate: '2026-12-15',
    clientOfflineId: overrides.clientOfflineId ?? 'mobile-7d1c2f',
    capturedOffline: overrides.capturedOffline ?? false,
  });
}

describe('buildCheckoutPayload', () => {
  it('builds a cash sale the shared server schema accepts', () => {
    const payload = build();

    expect(payload.tenderedMajor).toBe('1000.00');
    expect(payload.acceptedQuote.totalMinor).toBe('90000');
    expect(payload.lines).toEqual([{ productId: PRODUCT_ID, qty: 2, taxRatePct: 0 }]);
    expect(payload).not.toHaveProperty('capturedOffline');
  });

  it('marks sales captured offline', () => {
    expect(build({ capturedOffline: true }).capturedOffline).toBe(true);
  });

  it('rejects short cash and invalid retry IDs before queueing', () => {
    expect(() => build({ tenderedMinor: 89_999n })).toThrow('Cash received is less than the sale total');
    expect(() => build({ clientOfflineId: 'x' })).toThrow('Sale is not valid');
  });
});

describe('localIsoDate', () => {
  it('uses the phone calendar day, not UTC', () => {
    expect(localIsoDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});
