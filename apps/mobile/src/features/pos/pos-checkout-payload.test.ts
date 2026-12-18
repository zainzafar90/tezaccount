import { describe, expect, it } from 'vitest';
import type { CartLine } from './pos-cart';
import { buildCheckoutPayload, localIsoDate } from './pos-checkout-payload';
import { priceCart } from './pos-quote';

const PRODUCT_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const CUSTOMER_ID = '1f8fad5b-d9cb-469f-a165-70867728950e';
const PRICE_LIST_ID = '2f8fad5b-d9cb-469f-a165-70867728950e';
const lines: CartLine[] = [{ productId: PRODUCT_ID, name: 'LED Bulb', unitPriceMinor: '45000', itemDiscountBps: 0, qty: 2 }];

function build(overrides: {
  tenderedMinor?: bigint;
  capturedOffline?: boolean;
  clientOfflineId?: string;
  customerId?: string;
  priceListId?: string | null;
} = {}) {
  return buildCheckoutPayload({
    lines,
    quote: priceCart(lines, overrides.priceListId ?? null).quote,
    tenderedMinor: overrides.tenderedMinor ?? 100_000n,
    saleDate: '2026-12-15',
    clientOfflineId: overrides.clientOfflineId ?? 'mobile-7d1c2f',
    capturedOffline: overrides.capturedOffline ?? false,
    customerId: overrides.customerId,
    priceListId: overrides.priceListId,
  });
}

describe('buildCheckoutPayload', () => {
  it('builds a cash sale the shared server schema accepts', () => {
    const payload = build();

    expect(payload.tenderedMajor).toBe('1000.00');
    expect(payload.acceptedQuote.totalMinor).toBe('90000');
    expect(payload.lines).toEqual([{ productId: PRODUCT_ID, qty: 2, taxRatePct: 0 }]);
    expect(payload).not.toHaveProperty('capturedOffline');
    expect(payload).not.toHaveProperty('priceListId');
  });

  it('attaches customerId and explicit or standard priceListId on cash sales', () => {
    const tiered = build({ customerId: CUSTOMER_ID, priceListId: PRICE_LIST_ID });
    const standard = build({ priceListId: null });

    expect(tiered.customerId).toBe(CUSTOMER_ID);
    expect(tiered.priceListId).toBe(PRICE_LIST_ID);
    expect(tiered.acceptedQuote.priceListId).toBe(PRICE_LIST_ID);
    expect(standard.priceListId).toBeNull();
  });

  it('builds a credit sale with optional partial cash and credit-limit override', () => {
    const fullCredit = buildCheckoutPayload({
      saleType: 'credit',
      customerId: CUSTOMER_ID,
      priceListId: PRICE_LIST_ID,
      lines,
      quote: priceCart(lines, PRICE_LIST_ID).quote,
      paidNowMinor: 0n,
      saleDate: '2026-12-15',
      clientOfflineId: 'mobile-credit-1',
    });

    expect(fullCredit.saleType).toBe('credit');
    expect(fullCredit.customerId).toBe(CUSTOMER_ID);
    expect(fullCredit).not.toHaveProperty('tenderedMajor');
    expect(fullCredit).not.toHaveProperty('capturedOffline');

    const partial = buildCheckoutPayload({
      saleType: 'credit',
      customerId: CUSTOMER_ID,
      lines,
      quote: priceCart(lines).quote,
      paidNowMinor: 25_000n,
      overrideCreditLimit: true,
      saleDate: '2026-12-15',
      clientOfflineId: 'mobile-credit-2',
    });

    expect(partial.tenderedMajor).toBe('250.00');
    expect(partial.overrideCreditLimit).toBe(true);
  });

  it('marks sales captured offline', () => {
    expect(build({ capturedOffline: true }).capturedOffline).toBe(true);
  });

  it('rejects short cash, invalid credit deposits, and invalid retry IDs before queueing', () => {
    expect(() => build({ tenderedMinor: 89_999n })).toThrow('Cash received is less than the sale total');
    expect(() => build({ clientOfflineId: 'x' })).toThrow('Sale is not valid');
    expect(() => buildCheckoutPayload({
      saleType: 'credit',
      customerId: '',
      lines,
      quote: priceCart(lines).quote,
      paidNowMinor: 0n,
      saleDate: '2026-12-15',
      clientOfflineId: 'mobile-credit-3',
    })).toThrow('Select a named customer for a credit sale');
    expect(() => buildCheckoutPayload({
      saleType: 'credit',
      customerId: CUSTOMER_ID,
      lines,
      quote: priceCart(lines).quote,
      paidNowMinor: 90_000n,
      saleDate: '2026-12-15',
      clientOfflineId: 'mobile-credit-4',
    })).toThrow('Full amount received');
  });
});

describe('localIsoDate', () => {
  it('uses the phone calendar day, not UTC', () => {
    expect(localIsoDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});
