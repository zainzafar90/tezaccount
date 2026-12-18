import { useMemo } from 'react';
import type { SearchPartyHit } from './masters-search.api';
import { filterSyncedParties } from './masters-sync-filter';
import { useSyncedMasters } from './use-synced-masters';

export interface LocalPartySearchOptions {
  query: string;
  serverPending: boolean;
  eligible: boolean;
  pageSize: number;
}

export interface LocalPartySearchResult {
  active: boolean;
  items: SearchPartyHit[];
  total: number;
}

export interface DirectoryLocalEligibilityInput {
  minBalance?: string;
  maxBalance?: string;
  sortBy?: string;
  page: number;
  status: string;
}

export function isDirectoryLocalSearchEligible(input: DirectoryLocalEligibilityInput): boolean {
  return !input.minBalance && !input.maxBalance && !input.sortBy && input.page === 0
    && (input.status === 'all' || input.status === 'active');
}

export function mergeLocalPartyRows<TRow extends { id: string }>(
  localHits: readonly SearchPartyHit[],
  serverRows: readonly TRow[],
  toFallbackRow: (hit: SearchPartyHit) => TRow,
  mergeExisting?: (existing: TRow, hit: SearchPartyHit) => TRow
): Array<TRow & { balancePending?: boolean }> {
  const byId = new Map<string, TRow>(serverRows.map((row) => [row.id, row]));

  return localHits.map((hit) => {
    const existing = byId.get(hit.id);

    if (existing) {
      return mergeExisting ? mergeExisting(existing, hit) : existing;
    }

    return { ...toFallbackRow(hit), balancePending: true };
  });
}

export function selectLocalPartyHits(
  items: readonly SearchPartyHit[],
  query: string,
  pageSize: number
): LocalPartySearchResult {
  if (!query.trim()) {
    return { active: false, items: [], total: 0 };
  }

  const result = filterSyncedParties(items, query, pageSize);

  /* Zero local hits may miss archived/email matches */
  if (result.items.length === 0) {
    return { active: false, items: [], total: 0 };
  }

  return { active: true, items: result.items, total: result.total };
}

export function useLocalPartySearch(
  type: 'customers' | 'suppliers',
  options: LocalPartySearchOptions
): LocalPartySearchResult {
  const { query, serverPending, eligible, pageSize } = options;
  const synced = useSyncedMasters<SearchPartyHit>(type, true);
  const canSearch = eligible && serverPending && query.trim().length > 0 && synced.ready && !synced.capped;

  return useMemo(
    () => (canSearch ? selectLocalPartyHits(synced.items, query, pageSize) : { active: false, items: [], total: 0 }),
    [canSearch, synced.items, query, pageSize]
  );
}
