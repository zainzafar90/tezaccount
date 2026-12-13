import { describe, expect, it } from 'vitest';
import { calculateDocumentLine, convertQtyToBaseUnits } from '../index.js';

describe('UOM base conversion matches exact pricing quantity scaling', () => {
  it('uses exact half-up 4dp decimal scaling so inventory consumption matches invoiced quantity', () => {
    const qty = 1.00185;
    const pricing = calculateDocumentLine({
      qty,
      unitPriceMinor: 100_000n,
      itemDiscountBps: 0,
      customerDiscountBps: 0,
      taxRateBps: 0,
    });
    const consumedBase = convertQtyToBaseUnits(qty, 10);

    expect(pricing.grossMinor).toBe(100_190n);
    expect(consumedBase).toBe(10.019);
  });
});
