import { describe, expect, it } from 'vitest';
import { EMPTY_POS_DRAFT } from './pos-cart-storage';
import { buildPosCheckoutPayload } from './pos-checkout-payload';
import { computePosCartTotals } from './pos-cart-totals';
import { applyCustomerPriceRates } from './use-pos-customer-prices';

const line = { productId: 'p', name: 'Cable', unitPrice: 30, qty: 1 };

describe('pos cart totals', () => {
  it('matches accounting-core for a 2.55% discount', () => {
    expect(computePosCartTotals([line], 'pct', '2.55', 0)).toMatchObject({ discount: 0.77, total: 29.23 });
  });

  it('splits a flat discount across lines and caps it at the subtotal', () => {
    const lines = [line, { ...line, productId: 'q', unitPrice: 10.1 }];

    expect(computePosCartTotals(lines, 'amount', '1', 0)).toMatchObject({ subtotal: 40.1, discount: 1, total: 39.1 });
    expect(computePosCartTotals(lines, 'amount', '999', 0).total).toBe(0);
  });

  it('treats a flat discount with more than 2 decimals as none, same as the payload', () => {
    expect(computePosCartTotals([line], 'amount', '1.005', 0)).toMatchObject({ discount: 0, total: 30 });
    expect(buildPosCheckoutPayload({ ...EMPTY_POS_DRAFT, discountValue: '1.005' }, [line], '2026-12-09', 'id').discountValue).toBeUndefined();
    expect(buildPosCheckoutPayload({ ...EMPTY_POS_DRAFT, discountValue: '1.5' }, [line], '2026-12-09', 'id').discountValue).toBe(1.5);
  });

  it('adds tax after discount', () => {
    expect(computePosCartTotals([line], 'amount', '10', 18).total).toBe(23.6);
  });
});

describe('accepted POS prices', () => {
  const dealer = { ...line, unitPrice: 850, unitPriceMinor: '85000', defaultDiscountBps: 1000 };

  it('applies the resolved discount only when no positive counter discount was submitted', () => {
    for (const value of ['', '0']) {
      expect(computePosCartTotals([dealer], 'pct', value, 0, 'tier').quote).toEqual({
        priceListId: 'tier', totalMinor: '76500',
        lines: [{ productId: 'p', unitPriceMinor: '85000', discountMinor: '8500', lineTotalMinor: '76500' }],
      });
      expect(computePosCartTotals([dealer], 'amount', value, 0).total).toBe(765);
    }

    expect(computePosCartTotals([dealer], 'pct', '5', 0).total).toBe(807.5);
    expect(computePosCartTotals([dealer], 'amount', '10', 0).total).toBe(840);
    expect(computePosCartTotals([dealer], 'amount', '', 18).total).toBe(902.7);
    expect(computePosCartTotals([{ ...dealer, defaultDiscountBps: 0 }], 'amount', '', 0).total).toBe(850);
  });

  it('never maps an accepted price to a manual override', () => {
    const { quote } = computePosCartTotals([dealer], 'amount', '', 0);
    const online = buildPosCheckoutPayload(EMPTY_POS_DRAFT, [line], '2026-12-09', 'retry', false, quote);
    const offline = buildPosCheckoutPayload(EMPTY_POS_DRAFT, [line], '2026-12-09', 'queue', false, quote, true);

    expect(offline.capturedOffline).toBe(true);
    expect(online.capturedOffline).toBeUndefined();
    expect(online.acceptedQuote).toEqual(quote);
    expect(online.lines).toEqual([{ productId: 'p', qty: 1, taxRatePct: 0 }]);
  });
});

describe('manual rate from Rapid Entry', () => {
  const dealer = { productId: 'p', name: 'Panel', unitPrice: 850, unitPriceMinor: '85000', defaultDiscountBps: 1000, qty: 2 };
  const manual = { ...dealer, rateOverrideMinor: '80000' };
  const fitting = { productId: 's', name: 'Screen Fitting', unitPrice: 500, unitPriceMinor: '50000', qty: 1 };

  it('replaces the unit price but keeps the dealer discount and a service line', () => {
    expect(computePosCartTotals([manual, fitting], 'amount', '', 0, 'tier').quote).toEqual({
      priceListId: 'tier', totalMinor: '194000',
      lines: [
        { productId: 'p', unitPriceMinor: '80000', discountMinor: '16000', lineTotalMinor: '144000' },
        { productId: 's', unitPriceMinor: '50000', discountMinor: '0', lineTotalMinor: '50000' },
      ],
    });
  });

  it('lets a counter discount replace the dealer discount on the manual rate, same as list rates', () => {
    expect(computePosCartTotals([manual, fitting], 'pct', '5', 0).quote.totalMinor).toBe('199500');
    expect(computePosCartTotals([manual, fitting], 'amount', '100', 0).quote.lines.map((l) => l.discountMinor)).toEqual(['7619', '2381']);
    expect(computePosCartTotals([manual, fitting], 'amount', '100', 0).quote.totalMinor).toBe('200000');
  });

  it('sends the manual rate as exact minor units only for overridden lines', () => {
    const payload = buildPosCheckoutPayload(EMPTY_POS_DRAFT, [manual, fitting], '2026-12-09', 'id');

    expect(payload.lines).toEqual([
      { productId: 'p', qty: 2, taxRatePct: 0, unitPriceMinor: '80000' },
      { productId: 's', qty: 1, taxRatePct: 0 },
    ]);
  });

  it('keeps the manual rate when customer prices are reapplied', () => {
    const [priced] = applyCustomerPriceRates([{ ...manual, unitPriceMinor: '120000', defaultDiscountBps: 0 }], {
      p: { unitPriceMinor: '85000', defaultDiscountBps: 1000 },
    });

    expect(priced).toMatchObject({ unitPriceMinor: '85000', defaultDiscountBps: 1000, rateOverrideMinor: '80000' });
  });
});
