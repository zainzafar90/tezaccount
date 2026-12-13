import { describe, expect, it } from 'vitest';
import {
  estimateCreditReturnSurplus,
  estimateSingleLineReturnSurplus,
  resolveDrawerRefundMode,
  resolveLineRefundMode,
} from './return-refund-picker';
import type { ReturnableLineDto } from './quick-return.api';

describe('return refund surplus and mode rules', () => {
  it('computes surplus per division slice instead of whole-invoice balance using exact minor math', () => {
    const surplus = estimateCreditReturnSurplus({
      lines: [
        { id: 'l1', businessUnitId: 'u-paid', unitName: 'Panels', qty: 3, creditedQty: 1, lineTotal: 100 },
        { id: 'l2', businessUnitId: 'u-open', unitName: 'Batteries', qty: 1, lineTotal: 1000 },
      ],
      slices: [
        { businessUnitId: 'u-paid', unitName: 'Panels', remaining: 0 },
        { businessUnitId: 'u-open', unitName: 'Batteries', remaining: 1000 },
      ],
      qtyByLine: { l1: '1', l2: '0' },
      fallbackBalanceDue: 1000,
    });

    expect(surplus).toBe(33.34);
  });

  it('returns 0 surplus when return stays within unpaid slice balance', () => {
    const surplus = estimateCreditReturnSurplus({
      lines: [{ id: 'l1', businessUnitId: 'u1', unitName: 'Panels', qty: 2, lineTotal: 2000 }],
      slices: [{ businessUnitId: 'u1', unitName: 'Panels', remaining: 2000 }],
      qtyByLine: { l1: '1' },
      fallbackBalanceDue: 2000,
    });

    expect(surplus).toBe(0);
    expect(resolveDrawerRefundMode(surplus, false, 'cash_refund')).toBeUndefined();
    expect(estimateSingleLineReturnSurplus({ qty: 1, unitNetRate: 33.33, unitRemaining: 33.33 }).surplus).toBe(0);
  });

  it('locks walk-in surplus to cash_refund and respects named customer choice', () => {
    expect(resolveDrawerRefundMode(500, true, 'credit_khata')).toBe('cash_refund');
    expect(resolveDrawerRefundMode(500, false, 'credit_khata')).toBe('credit_khata');
    expect(resolveDrawerRefundMode(500, false, 'cash_refund')).toBe('cash_refund');
  });

  it('derives a single-line refund mode from the division slice balance and walk-in Customer', () => {
    const line = { unitNetRate: 500, unitSliceRemaining: 200, invoiceBalanceDue: 900, customerName: 'Ali Traders' } as ReturnableLineDto;

    expect(resolveLineRefundMode(line, 1, 'credit_khata')).toBe('credit_khata');
    expect(resolveLineRefundMode({ ...line, unitSliceRemaining: 500 }, 1, 'cash_refund')).toBeUndefined();
    expect(resolveLineRefundMode({ ...line, customerName: 'Walk-in Customer' }, 1, 'credit_khata')).toBe('cash_refund');
  });
});
