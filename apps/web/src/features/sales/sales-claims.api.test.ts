import { describe, expect, it } from 'vitest';
import { parseClaimStatusFilter, resolveClaimsEmptyKey } from './sales-claims.api';

describe('sales claims register filters and stale placeholder suppression', () => {
  it('suppresses mismatched placeholder rows whenever filter or search is still resolving', () => {
    expect(resolveClaimsEmptyKey({
      isPending: false, hasData: true, isStaleQuery: true, rowCount: 4, isFiltered: true,
    })).toBe('returnsPage.claims.loading');

    expect(resolveClaimsEmptyKey({
      isPending: false, hasData: true, isStaleQuery: false, rowCount: 4, isFiltered: true,
    })).toBeNull();

    expect(resolveClaimsEmptyKey({
      isPending: false, hasData: true, isStaleQuery: false, rowCount: 0, isFiltered: true,
    })).toBe('returnsPage.claims.noMatches');

    expect(resolveClaimsEmptyKey({
      isPending: false, hasData: true, isStaleQuery: false, rowCount: 0, isFiltered: false,
    })).toBe('returnsPage.claims.empty');
  });

  it('normalizes unknown URL status values back to all', () => {
    expect(parseClaimStatusFilter('settled')).toBe('settled');
    expect(parseClaimStatusFilter('bogus')).toBe('all');
  });
});
