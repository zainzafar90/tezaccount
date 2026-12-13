import { describe, expect, it } from 'vitest';
import { computeDocumentLinePricing } from '@tezaccount/accounting-core';
import { minorToNumber } from '@tezaccount/shared';
import { computeSalesDraftTotals, createEmptySalesLine } from './sales-line-draft.reducer';

describe('computeSalesDraftTotals exact accounting-core parity', () => {
  it('matches accounting-core rounding and discount precedence without float drift', () => {
    const products = new Map([['p1', { salePrice: 10.05 }], ['p2', { salePrice: 100 }]]);
    const roundingLine = { ...createEmptySalesLine('l1'), productId: 'p1', qty: '1', unitPrice: '10.05', discountPct: '10', taxRatePct: '0' };
    const precedenceLine = { ...createEmptySalesLine('l2'), productId: 'p2', qty: '1', unitPrice: '100', discountPct: '20', taxRatePct: '0' };
    const expectedRounding = computeDocumentLinePricing({
      qty: 1, unitPriceMinor: 1005n, itemDiscountBps: 1000, customerDiscountBps: 0, taxBps: 0,
    });
    const expectedPrecedence = computeDocumentLinePricing({
      qty: 1, unitPriceMinor: 10000n, itemDiscountBps: 2000, customerDiscountBps: 1000, taxBps: 0,
    });
    const res1 = computeSalesDraftTotals([roundingLine], products, 0);
    const res2 = computeSalesDraftTotals([precedenceLine], products, 10);

    expect(res1.lineTotals[0]).toBe(minorToNumber(expectedRounding.lineTotalMinor));
    expect(res2.lineTotals[0]).toBe(minorToNumber(expectedPrecedence.lineTotalMinor));
  });
});
