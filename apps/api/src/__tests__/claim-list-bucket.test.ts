import { describe, expect, it } from 'vitest';
import { claimMachine } from '@tezaccount/accounting-core';
import { CLAIM_STATUSES } from '@tezaccount/shared';
import { claimListBucket, claimStatusesInBucket } from '../modules/claims/claim-list-bucket.js';

describe('Claim list buckets', () => {
  it('treats exactly the non-terminal statechart states as open', () => {
    const nonTerminal = claimMachine.states.filter((state) => !claimMachine.terminalStates.includes(state));

    expect(claimStatusesInBucket('open')).toEqual(nonTerminal);
    expect(claimStatusesInBucket('open')).toEqual(['logged', 'inspected', 'approved']);
  });

  it('keeps rejected Claims out of both open and settled', () => {
    expect(claimListBucket('rejected')).toBe('rejected');
    expect(claimStatusesInBucket('open')).not.toContain('rejected');
    expect(claimStatusesInBucket('settled')).toEqual(['settled']);
  });

  it('maps every Claim status to exactly one bucket', () => {
    const buckets = (['open', 'settled', 'rejected'] as const).flatMap((bucket) => claimStatusesInBucket(bucket));

    expect([...buckets].sort()).toEqual([...CLAIM_STATUSES].sort());
    expect(CLAIM_STATUSES.map((status) => claimListBucket(status))).toEqual(['open', 'open', 'open', 'rejected', 'settled']);
  });

  it('rejects statuses outside the statechart', () => {
    expect(() => claimListBucket('closed')).toThrow(/Unknown claim status/);
  });
});
