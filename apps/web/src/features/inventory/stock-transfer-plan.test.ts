import { describe, expect, it } from 'vitest';
import { attemptFor, exceedsCombinedStock, onHandAt, previewTransfer, type TransferAttempts } from './stock-transfer-plan';

const rows = [{ productId: 'p', warehouseId: 'w1', qty: 10 }];
const draft = { today: '2026-12-09', fromId: 'w1', toId: 'w2', notes: '' };
const line = (key: string, qty: string) => ({ key, productId: 'p', qty });

describe('stock transfer preview', () => {
  it('shows before and after for both locations', () => {
    expect(previewTransfer(12, 0, 5)).toEqual({
      fromBefore: 12,
      fromAfter: 7,
      toBefore: 0,
      toAfter: 5,
      exceedsAvailable: false,
    });
  });

  it('blocks a quantity above what the source holds', () => {
    expect(previewTransfer(3, 0, 4).exceedsAvailable).toBe(true);
    expect(previewTransfer(3, 0, 3).exceedsAvailable).toBe(false);
  });

  it('treats empty or invalid qty as zero movement', () => {
    expect(previewTransfer(3, 1, Number.NaN)).toMatchObject({ fromAfter: 3, toAfter: 1, exceedsAvailable: false });
  });

  it('reads on-hand per product and location, zero when absent', () => {
    const located = [{ productId: 'p', warehouseId: 'w1', qty: 12 }];

    expect(onHandAt(located, 'p', 'w1')).toBe(12);
    expect(onHandAt(located, 'p', 'w2')).toBe(0);
  });
});

describe('exceedsCombinedStock', () => {
  it('blocks two lines of the same product that together exceed stock', () => {
    expect(exceedsCombinedStock([line('a', '6'), line('b', '6')], rows, 'w1', new Map())).toBe(true);
    expect(exceedsCombinedStock([line('a', '6'), line('b', '4')], rows, 'w1', new Map())).toBe(false);
  });

  it('skips lines that already have a pending attempt', () => {
    const attempts: TransferAttempts = new Map();

    attemptFor(attempts, line('a', '6'), draft);

    expect(exceedsCombinedStock([line('a', '6'), line('b', '6')], rows, 'w1', attempts)).toBe(false);
  });
});

describe('attemptFor', () => {
  it('replays the first payload exactly even if the line or draft changed', () => {
    const attempts: TransferAttempts = new Map();
    const first = attemptFor(attempts, line('a', '6'), draft);
    const replay = attemptFor(attempts, line('a', '9'), { ...draft, today: '2026-12-10', notes: 'x' });

    expect(replay).toBe(first);
    expect(replay).toMatchObject({ qty: 6, transferDate: '2026-12-09', idempotencyKey: 'a' });
  });
});

describe('toTenThousandths', () => {
  it('sums fractional duplicate lines without float drift', () => {
    const fractional = [{ productId: 'p', warehouseId: 'w1', qty: 0.3 }];

    expect(exceedsCombinedStock([line('a', '0.10'), line('b', '0.20')], fractional, 'w1', new Map())).toBe(false);
    expect(exceedsCombinedStock([line('a', '0.10'), line('b', '0.21')], fractional, 'w1', new Map())).toBe(true);
  });
});
