import type { SearchPartyHit, SearchProductHit } from './masters-search.api';

export function mergeSyncDelta<T extends { id: string; status: string }>(
  current: readonly T[],
  delta: readonly T[],
  full: boolean
): T[] {
  const byId = new Map<string, T>();

  if (!full) {
    for (const item of current) {
      byId.set(item.id, item);
    }
  }

  for (const item of delta) {
    if (item.status === 'active') {
      byId.set(item.id, item);
    } else {
      byId.delete(item.id);
    }
  }

  return Array.from(byId.values());
}

function partyRank(item: SearchPartyHit, qLower: string): number {
  const acct = item.accountNumber.toLowerCase();
  const name = item.businessName.toLowerCase();

  if (acct === qLower) {
    return 0;
  }

  if (name.startsWith(qLower)) {
    return 1;
  }

  if (acct.startsWith(qLower)) {
    return 2;
  }

  return 3;
}

function cmpParty(a: SearchPartyHit, b: SearchPartyHit): number {
  const byName = a.businessName.localeCompare(b.businessName, undefined, { sensitivity: 'base' });

  return byName !== 0 ? byName : a.id.localeCompare(b.id);
}

export function filterSyncedParties<T extends SearchPartyHit>(
  items: readonly T[],
  query: string,
  limit = 60
): { items: T[]; total: number } {
  const qLower = query.trim().toLowerCase();

  if (!qLower) {
    const sorted = [...items].sort(cmpParty);

    return { items: sorted.slice(0, limit), total: sorted.length };
  }

  const tokens = qLower.split(/\s+/).filter(Boolean);
  const matched: T[] = [];

  for (const item of items) {
    const haystack = `${item.accountNumber} ${item.businessName} ${item.phone}`.toLowerCase();

    if (tokens.every((tok) => haystack.includes(tok))) {
      matched.push(item);
    }
  }

  matched.sort((a, b) => {
    const diff = partyRank(a, qLower) - partyRank(b, qLower);

    return diff !== 0 ? diff : cmpParty(a, b);
  });

  return { items: matched.slice(0, limit), total: matched.length };
}

function productRank(item: SearchProductHit, qLower: string): number {
  const code = item.code.toLowerCase();
  const sku = (item.sku ?? '').toLowerCase();
  const barcode = (item.barcode ?? '').toLowerCase();
  const name = item.name.toLowerCase();

  if (code === qLower || sku === qLower || barcode === qLower) {
    return 0;
  }

  if (code.startsWith(qLower) || sku.startsWith(qLower) || barcode.startsWith(qLower)) {
    return 1;
  }

  if (name.startsWith(qLower)) {
    return 2;
  }

  return 3;
}

export function filterSyncedProducts(
  items: readonly SearchProductHit[],
  query: string,
  opts?: { inStock?: boolean; posSellable?: boolean },
  limit = 60
): { items: SearchProductHit[]; total: number } {
  const qLower = query.trim().toLowerCase();
  const tokens = qLower ? qLower.split(/\s+/).filter(Boolean) : [];
  const matched: SearchProductHit[] = [];

  for (const item of items) {
    if (opts?.inStock && item.stockOnHand <= 0) {
      continue;
    }

    if (opts?.posSellable && item.productType !== 'service' && item.stockOnHand <= 0) {
      continue;
    }

    if (tokens.length > 0) {
      const haystack = `${item.code} ${item.sku ?? ''} ${item.barcode ?? ''} ${item.name} ${item.familyName ?? ''}`.toLowerCase();

      if (!tokens.every((tok) => haystack.includes(tok))) {
        continue;
      }
    }

    matched.push(item);
  }

  matched.sort((a, b) => {
    if (qLower) {
      const diff = productRank(a, qLower) - productRank(b, qLower);

      if (diff !== 0) {
        return diff;
      }
    }

    const byCode = a.code.localeCompare(b.code, undefined, { sensitivity: 'base' });

    return byCode !== 0 ? byCode : a.id.localeCompare(b.id);
  });

  return { items: matched.slice(0, limit), total: matched.length };
}
