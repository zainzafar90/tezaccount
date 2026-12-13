import { describe, expect, it } from 'vitest';
import { computeSalesDraftTotals, createEmptySalesLine, isSalesLineComplete } from './sales-line-draft.reducer';

describe('sales-line-draft.reducer', () => {
  it('computes totalQty and minor-rounded totals using catalog prices and customer discount defaults', () => {
    const prodMap = new Map([
      ['p1', { salePrice: 1800 }],
      ['p2', { salePrice: 1550 }],
    ]);
    const lines = [
      { ...createEmptySalesLine('1'), productId: 'p1', qty: '3', unitPrice: '1570', discountPct: '0', taxRatePct: '0' },
      { ...createEmptySalesLine('2'), productId: 'p2', qty: '2', unitPrice: '', discountPct: '', taxRatePct: '10' },
      { ...createEmptySalesLine('3'), productId: '', qty: '1', unitPrice: '500' },
    ];

    const res = computeSalesDraftTotals(lines, prodMap, 5);

    expect(res.totalQty).toBe(5);
    expect(res.lineTotals[0]).toBe(4710);
    expect(res.lineTotals[1]).toBe(3239.5);
    expect(res.lineTotals[2]).toBe(0);
    expect(res.estimatedTotal).toBe(7949.5);
  });

  it('treats a line as complete only once it has a product and a positive qty', () => {
    const blank = createEmptySalesLine('b');

    expect(isSalesLineComplete(blank)).toBe(false);
    expect(isSalesLineComplete({ ...blank, productId: 'p1' })).toBe(true);
    expect(isSalesLineComplete({ ...blank, productId: 'p1', qty: '0' })).toBe(false);
    expect(isSalesLineComplete({ ...blank, productId: 'p1', qty: '' })).toBe(false);
  });
});
