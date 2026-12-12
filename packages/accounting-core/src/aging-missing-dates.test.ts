import { describe, expect, it } from 'vitest';
import { computeAgingBuckets } from './aging-crosstab.js';

describe('Open documents without a supplied due date', () => {
  it('keeps their value in the total and out of every dated bucket', () => {
    const items = [
      { dueDate: '2026-01-01', balanceMinor: 401n },
      { dueDate: null, balanceMinor: 703n },
      { dueDate: null, balanceMinor: -10n },
    ];

    expect(computeAgingBuckets(items, '2026-01-05')).toEqual({
      currentMinor: 0n, d1To30Minor: 401n, d31To60Minor: 0n, d61To90Minor: 0n,
      d90PlusMinor: 0n, undatedMinor: 703n, totalMinor: 1104n,
    });
  });

  it('continues to reject malformed dates', () => {
    expect(() => computeAgingBuckets([{ dueDate: '2026-02-31', balanceMinor: 1n }], '2026-04-01')).toThrow();
  });
});
