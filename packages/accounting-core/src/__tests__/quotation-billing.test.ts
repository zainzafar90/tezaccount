import { describe, expect, it } from 'vitest';
import { defaultBillingPolicy, minorToDecimalString, toMinor } from '@tezaccount/shared';
import { billingMachine, calculateDocumentLine, checkStatechart, computeDocumentLinePricing, quotationExcess, transition } from '../index.js';

describe('Quotation billing', () => {
  const original = [{ lineId: 'one', qty: '1', unitPrice: '100.00' }];
  const policy = {
    version: 1, quantity: { mode: 'warning', toleranceBps: 150 }, price: { mode: 'approval', toleranceBps: 100 },
  } as const;
  const decision = (qty: string, unitPrice: string) => quotationExcess(policy, original, [{ lineId: 'one', qty, unitPrice }]);

  it('compares original quantities and prices independently without rounding tolerances', () => {
    expect(decision('1.0150', '101.00')).toBe('within');
    expect(decision('1.0151', '101.00')).toBe('warning');
    expect(decision('1.0151', '101.01')).toBe('approval');
    expect(decision('0.9999', '102.00')).toBe('invalid');
    expect(quotationExcess(policy, original, [])).toBe('invalid');
    expect(quotationExcess(policy, original, [{ lineId: 'two', qty: '2', unitPrice: '103' }])).toBe('invalid');
    expect(quotationExcess(defaultBillingPolicy, original, [{ lineId: 'one', qty: '1.0001', unitPrice: '100' }])).toBe('strict');
    expect(quotationExcess(policy, [{ lineId: 'one', qty: '1', unitPrice: '0' }], original)).toBe('approval');
  });

  it('requires independent approval and prevents reuse of a decision', () => {
    expect(checkStatechart(billingMachine).ok).toBe(true);
    expect(() => transition(billingMachine, 'pending', 'approve', { independent: false })).toThrow();
    expect(transition(billingMachine, 'pending', 'approve', { independent: true }).to).toBe('authorized');
    expect(() => transition(billingMachine, 'applied', 'apply', { independent: true })).toThrow();
  });

  it('prices and persists 4-decimal fractional quantities identically without IEEE-754 drift', () => {
    const qty = 1.23495;
    const persisted = minorToDecimalString(toMinor(qty, 4), 4);
    const initial = computeDocumentLinePricing({ qty, unitPriceMinor: 1_000_000n, itemDiscountBps: 0, customerDiscountBps: 0, taxBps: 0 });
    const rehydrated = computeDocumentLinePricing({ qty: Number(persisted), unitPriceMinor: 1_000_000n, itemDiscountBps: 0, customerDiscountBps: 0, taxBps: 0 });

    expect(persisted).toBe('1.2350');
    expect(initial.lineTotalMinor).toBe(1_235_000n);
    expect(rehydrated.lineTotalMinor).toBe(initial.lineTotalMinor);

    const largeQty = 300_000_000_000.0004;
    const qLine = computeDocumentLinePricing({ qty: largeQty, unitPriceMinor: 10_000n, itemDiscountBps: 0, customerDiscountBps: 0, taxBps: 0 });
    const invLine = calculateDocumentLine({ qty: largeQty, unitPriceMinor: 10_000n, itemDiscountBps: 0, customerDiscountBps: 0, taxRateBps: 0 });

    expect(qLine.lineTotalMinor).toBe(3_000_000_000_000_004n);
    expect(invLine.netTotalMinor).toBe(qLine.lineTotalMinor);
  });
});
