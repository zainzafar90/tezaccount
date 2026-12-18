import { describe, expect, it } from 'vitest';
import type { CartLine } from './pos-cart';
import {
  applyResolvedPrices,
  AUTO_PRICE_LIST,
  evaluateCreditSale,
  isNamedPosCustomer,
  priceListChipLabel,
  priceListOverrideFor,
  priceListQueryParam,
  resolvePricingState,
  STANDARD_PRICE_LIST,
  type PosCustomer,
} from './pos-pricing';

const PROD_A = '0f8fad5b-d9cb-469f-a165-70867728950e';
const PROD_B = '1f8fad5b-d9cb-469f-a165-70867728950e';
const LIST_ID = '2f8fad5b-d9cb-469f-a165-70867728950e';

const noori: PosCustomer = { id: '3f8fad5b-d9cb-469f-a165-70867728950e', businessName: 'Noori Lab', phone: '0300', accountNumber: 'C-01' };
const walkIn: PosCustomer = { id: '4f8fad5b-d9cb-469f-a165-70867728950e', businessName: 'Walk-in Customer', phone: '', accountNumber: 'C-00' };
const baseLines: CartLine[] = [
  { productId: PROD_A, name: 'Panel A', unitPriceMinor: '100000', itemDiscountBps: 500, qty: 2 },
  { productId: PROD_B, name: 'Panel B', unitPriceMinor: '50000', itemDiscountBps: 0, qty: 1 },
];

describe('pos pricing helpers', () => {
  it('distinguishes named customers from walk-in accounts', () => {
    expect(isNamedPosCustomer(noori)).toBe(true);
    expect(isNamedPosCustomer(walkIn)).toBe(false);
    expect(isNamedPosCustomer(null)).toBe(false);
  });

  it('maps price list selections to payload overrides, query params, and labels', () => {
    const custom = { kind: 'list' as const, id: LIST_ID, name: 'Wholesale' };

    expect(priceListOverrideFor(AUTO_PRICE_LIST)).toBeUndefined();
    expect(priceListOverrideFor(STANDARD_PRICE_LIST)).toBeNull();
    expect(priceListOverrideFor(custom)).toBe(LIST_ID);

    expect(priceListQueryParam(AUTO_PRICE_LIST)).toBeUndefined();
    expect(priceListQueryParam(STANDARD_PRICE_LIST)).toBe('none');
    expect(priceListQueryParam(custom)).toBe(LIST_ID);

    expect(priceListChipLabel(AUTO_PRICE_LIST, 'Dealer A', 'Default Tier')).toBe('Auto · Dealer A');
    expect(priceListChipLabel(AUTO_PRICE_LIST, null, 'Default Tier')).toBe('Auto · Default Tier');
    expect(priceListChipLabel(AUTO_PRICE_LIST, null, null)).toBe('Auto');
    expect(priceListChipLabel(STANDARD_PRICE_LIST, 'Dealer A', null)).toBe('Standard');
    expect(priceListChipLabel(custom, null, null)).toBe('Wholesale');
  });

  it('applies resolved unit prices and effective discounts without mutating unchanged carts', () => {
    const updated = applyResolvedPrices(baseLines, {
      [PROD_A]: { unitPriceMinor: '85000', defaultDiscountBps: 0 },
      [PROD_B]: { unitPriceMinor: '50000', defaultDiscountBps: 1000 },
    });

    expect(updated[0]).toMatchObject({ unitPriceMinor: '85000', itemDiscountBps: 0 });
    expect(updated[1]).toMatchObject({ unitPriceMinor: '50000', itemDiscountBps: 1000 });
    expect(applyResolvedPrices(baseLines, undefined)).toBe(baseLines);
    expect(applyResolvedPrices(baseLines, {
      [PROD_A]: { unitPriceMinor: '100000', defaultDiscountBps: 500 },
    })).toBe(baseLines);
  });

  it('guards offline non-retail and unknown-options Auto pricing while allowing confirmed retail or Standard offline', () => {
    expect(resolvePricingState({
      cartCount: 0, online: false, customer: noori, selection: AUTO_PRICE_LIST, optionsKnown: false, hasData: false, fetching: false, hasError: false,
    })).toBe('ready');

    expect(resolvePricingState({
      cartCount: 1, online: false, customer: null, selection: AUTO_PRICE_LIST, optionsKnown: false, hasData: false, fetching: false, hasError: false,
    })).toBe('unavailable');

    expect(resolvePricingState({
      cartCount: 1, online: false, customer: null, selection: AUTO_PRICE_LIST, optionsKnown: true, hasData: false, fetching: false, hasError: false,
    })).toBe('ready');

    expect(resolvePricingState({
      cartCount: 1, online: false, customer: null, selection: AUTO_PRICE_LIST, optionsKnown: true, defaultPriceListId: LIST_ID, hasData: false, fetching: false, hasError: false,
    })).toBe('unavailable');

    expect(resolvePricingState({
      cartCount: 1, online: false, customer: null, selection: STANDARD_PRICE_LIST, optionsKnown: false, hasData: false, fetching: false, hasError: false,
    })).toBe('ready');

    expect(resolvePricingState({
      cartCount: 1, online: false, customer: noori, selection: AUTO_PRICE_LIST, optionsKnown: true, hasData: false, fetching: false, hasError: false,
    })).toBe('unavailable');

    expect(resolvePricingState({
      cartCount: 1, online: true, customer: noori, selection: AUTO_PRICE_LIST, optionsKnown: true, hasData: false, fetching: true, hasError: false,
    })).toBe('loading');

    expect(resolvePricingState({
      cartCount: 1, online: true, customer: noori, selection: AUTO_PRICE_LIST, optionsKnown: true, hasData: false, fetching: false, hasError: true,
    })).toBe('unavailable');
  });

  it('evaluates credit exposure, partial deposits, zero-limit blocks, and defers when balance is unknown', () => {
    const partial = evaluateCreditSale({
      totalMinor: 100_000n, paidNowMinor: 30_000n, openBalanceMinor: 50_000n, creditLimitMinor: 100_000n, blockZeroCreditLimit: false,
    });

    expect(partial).toMatchObject({
      validAmount: true, exceedsTotal: false, fullPaidOnCredit: false,
      onCreditMinor: 70_000n, projectedExposureMinor: 120_000n, overLimit: true, blockedAtZero: false,
    });

    const zeroBlocked = evaluateCreditSale({
      totalMinor: 50_000n, paidNowMinor: 0n, openBalanceMinor: 0n, creditLimitMinor: 0n, blockZeroCreditLimit: true,
    });

    expect(zeroBlocked).toMatchObject({ onCreditMinor: 50_000n, overLimit: true, blockedAtZero: true });

    const unknownBalance = evaluateCreditSale({
      totalMinor: 40_000n, paidNowMinor: 0n, openBalanceMinor: undefined, creditLimitMinor: 0n, blockZeroCreditLimit: true,
    });

    expect(unknownBalance).toMatchObject({ onCreditMinor: 40_000n, overLimit: false, blockedAtZero: false });

    const advanceCovered = evaluateCreditSale({
      totalMinor: 40_000n, paidNowMinor: 0n, openBalanceMinor: -50_000n, creditLimitMinor: 0n, blockZeroCreditLimit: true,
    });

    expect(advanceCovered).toMatchObject({ onCreditMinor: 40_000n, projectedExposureMinor: -10_000n, overLimit: false, blockedAtZero: false });

    const fullPaid = evaluateCreditSale({
      totalMinor: 50_000n, paidNowMinor: 50_000n, openBalanceMinor: 0n, creditLimitMinor: 0n, blockZeroCreditLimit: true,
    });

    expect(fullPaid).toMatchObject({ fullPaidOnCredit: true, onCreditMinor: 0n, overLimit: false });
  });
});
