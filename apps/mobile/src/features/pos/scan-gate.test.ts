import { describe, expect, it } from 'vitest';
import { gateScan, type LastSighting } from './scan-gate';

function run(events: Array<[string, number]>): boolean[] {
  let last: LastSighting = { code: '', at: 0 };

  return events.map(([code, at]) => {
    const result = gateScan(last, code, at);

    last = result.last;

    return result.accept;
  });
}

describe('gateScan', () => {
  it('adds a barcode once while it stays in view', () => {
    expect(run([['A', 1_000], ['A', 1_100], ['A', 2_400], ['A', 3_800]])).toEqual([true, false, false, false]);
  });

  it('adds the same barcode again after it leaves view', () => {
    expect(run([['A', 1_000], ['A', 2_600]])).toEqual([true, true]);
  });

  it('adds a different barcode straight away', () => {
    expect(run([['A', 1_000], ['B', 1_050], ['A', 1_100]])).toEqual([true, true, true]);
  });
});
