import { minorToNumber } from '@tezaccount/shared';

export const accountColumn = { key: 'account', label: 'Account #' };
export const customerColumn = { key: 'party', label: 'Customer' };

export function changePercent(change: bigint, baseline: bigint): number | null {
  if (baseline === 0n) {
    return null;
  }

  const divisor = baseline < 0n ? -baseline : baseline;
  const magnitude = change < 0n ? -change : change;
  const rounded = (magnitude * 10_000n + divisor / 2n) / divisor;

  return minorToNumber(change < 0n ? -rounded : rounded);
}
