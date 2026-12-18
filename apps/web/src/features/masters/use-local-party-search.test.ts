import { describe, expect, it } from 'vitest';
import type { SearchPartyHit } from './masters-search.api';
import { mergeLocalPartyRows, selectLocalPartyHits } from './use-local-party-search';

const PARTIES: SearchPartyHit[] = [
  { id: 'c1', accountNumber: 'C-001', businessName: 'Noori Lab', phone: '0300-1111111', termDays: 15, status: 'active' },
  { id: 'c2', accountNumber: 'C-002', businessName: 'Noori Lab PANEL', phone: '0300-2222222', termDays: 30, status: 'active' },
  { id: 'c3', accountNumber: 'C-003', businessName: 'Ahmed General Store', phone: '0300-3333333', termDays: 7, status: 'active' },
];

describe('selectLocalPartyHits', () => {
  it('returns active hits when local snapshot matches the search query', () => {
    const result = selectLocalPartyHits(PARTIES, 'noori lab', 50);

    expect(result.active).toBe(true);
    expect(result.total).toBe(2);
    expect(result.items.map((p) => p.id)).toEqual(['c1', 'c2']);
  });

  it('stays inactive when local snapshot has zero matches so archived or email queries remain pending', () => {
    const byEmail = selectLocalPartyHits(PARTIES, 'archived@example.com', 50);
    const blank = selectLocalPartyHits(PARTIES, '   ', 50);

    expect(byEmail).toEqual({ active: false, items: [], total: 0 });
    expect(blank).toEqual({ active: false, items: [], total: 0 });
  });
});

describe('mergeLocalPartyRows', () => {
  it('preserves server balances while applying fresher synced identity fields and marking unseen hits pending', () => {
    const serverRows = [{ id: 'c1', name: 'Old Noori Name', balance: 45000 }];
    const merged = mergeLocalPartyRows(
      PARTIES.slice(0, 2),
      serverRows,
      (hit) => ({ id: hit.id, name: hit.businessName, balance: 0 }),
      (row, hit) => ({ ...row, name: hit.businessName })
    );

    expect(merged).toEqual([
      { id: 'c1', name: 'Noori Lab', balance: 45000 },
      { id: 'c2', name: 'Noori Lab PANEL', balance: 0, balancePending: true },
    ]);
  });
});
