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

export interface ProductFilterOptions {
  inStock?: boolean;
  posSellable?: boolean;
  inStockFirst?: boolean;
  categoryIds?: readonly string[];
  offset?: number;
}

export function filterSyncedProducts(
  items: readonly SearchProductHit[],
  query: string,
  opts?: ProductFilterOptions,
  limit = 60
): { items: SearchProductHit[]; total: number } {
  const qLower = query.trim().toLowerCase();
  const tokens = qLower ? qLower.split(/\s+/).filter(Boolean) : [];
  const allowedCategories = opts?.categoryIds && opts.categoryIds.length > 0 ? new Set(opts.categoryIds) : null;
  const matched: SearchProductHit[] = [];

  for (const item of items) {
    if (opts?.inStock && item.stockOnHand <= 0) {
      continue;
    }

    if (opts?.posSellable && item.productType !== 'service' && item.stockOnHand <= 0) {
      continue;
    }

    if (allowedCategories && (!item.categoryId || !allowedCategories.has(item.categoryId))) {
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

    if (opts?.inStockFirst) {
      const aOos = a.productType !== 'service' && Math.floor(a.stockOnHand) <= 0 ? 1 : 0;
      const bOos = b.productType !== 'service' && Math.floor(b.stockOnHand) <= 0 ? 1 : 0;

      if (aOos !== bOos) {
        return aOos - bOos;
      }
    }

    const byCode = a.code.localeCompare(b.code, undefined, { sensitivity: 'base' });

    return byCode !== 0 ? byCode : a.id.localeCompare(b.id);
  });

  const start = Math.max(0, opts?.offset ?? 0);

  return { items: matched.slice(start, start + limit), total: matched.length };
}

export function paginateSyncedProducts(
  items: readonly SearchProductHit[],
  query: string,
  opts: Omit<ProductFilterOptions, 'offset'> | undefined,
  pageSize: number,
  page: number
): { items: SearchProductHit[]; total: number; activePage: number } {
  const all = filterSyncedProducts(items, query, opts, Number.MAX_SAFE_INTEGER);
  const maxPage = Math.max(0, Math.ceil(all.total / pageSize) - 1);
  const activePage = Math.min(Math.max(0, page), maxPage);
  const start = activePage * pageSize;

  return { items: all.items.slice(start, start + pageSize), total: all.total, activePage };
}
