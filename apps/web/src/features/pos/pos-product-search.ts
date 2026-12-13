import type { QueryClient } from '@tanstack/react-query';
import { fetchMastersSearch, type MastersSearchResponse, type SearchProductHit } from '../masters/masters-search.api';

export interface PosSearchHit {
  product: SearchProductHit;
  matchedTerm: boolean;
  failed?: false;
}

export type PosSearchResult = PosSearchHit | { product: null; matchedTerm: false; failed: boolean };

export interface ResolvePosSearchOptions {
  preferPickIndex?: boolean;
  isOffline?: boolean;
  cachedLists?: SearchProductHit[][];
}

type ExactMatchLookup = { status: 'none' } | { status: 'unique'; product: SearchProductHit } | { status: 'ambiguous' };

export function cachedPosProductLists(qc: QueryClient): SearchProductHit[][] {
  return qc.getQueriesData<MastersSearchResponse<SearchProductHit>>({ queryKey: ['masters-search', 'products'] }).map(([, page]) => page?.items ?? []);
}

export function isPosSellableProduct(p: SearchProductHit): boolean {
  return p.status === 'active' && (p.productType === 'service' || p.stockOnHand > 0);
}

export function isExactProductCode(p: SearchProductHit, needle: string): boolean {
  return p.code.toLowerCase() === needle || (p.sku ?? '').toLowerCase() === needle || (p.barcode ?? '').toLowerCase() === needle;
}

export function resolveExactProductMatch(items: SearchProductHit[], term: string): ExactMatchLookup {
  const needle = term.trim().toLowerCase();

  if (!needle) {
    return { status: 'none' };
  }

  const matchedById = new Map<string, SearchProductHit>();

  for (const prod of items) {
    if (isExactProductCode(prod, needle)) {
      matchedById.set(prod.id, prod);
    }
  }

  if (matchedById.size === 0) {
    return { status: 'none' };
  }

  if (matchedById.size > 1) {
    return { status: 'ambiguous' };
  }

  const [only] = matchedById.values();

  return only ? { status: 'unique', product: only } : { status: 'none' };
}

export function findExactBarcodeHit(items: SearchProductHit[], term: string): SearchProductHit | undefined {
  const res = resolveExactProductMatch(items, term);

  return res.status === 'unique' ? res.product : undefined;
}

function collectEligibleCached(lists: SearchProductHit[][] | undefined, categoryIds: string[]): SearchProductHit[] {
  if (!lists || lists.length === 0) {
    return [];
  }

  const allowed = categoryIds.length > 0 ? new Set(categoryIds) : null;
  const seen = new Set<string>();
  const out: SearchProductHit[] = [];

  for (const prod of lists.flat()) {
    if (seen.has(prod.id) || !isPosSellableProduct(prod)) {
      continue;
    }

    if (allowed && (!prod.categoryId || !allowed.has(prod.categoryId))) {
      continue;
    }

    seen.add(prod.id);
    out.push(prod);
  }

  return out;
}

export function exactMatchToResult(lookup: ExactMatchLookup): PosSearchResult | null {
  if (lookup.status === 'unique') {
    return { product: lookup.product, matchedTerm: true };
  }

  return lookup.status === 'ambiguous' ? { product: null, matchedTerm: false, failed: true } : null;
}

/* Scanners submit before the debounced query settles */
export async function resolvePosSearchHit(
  items: SearchProductHit[],
  term: string,
  debouncedTerm: string,
  categoryIds: string[],
  pickIndex: number,
  isStale = false,
  options: ResolvePosSearchOptions = {}
): Promise<PosSearchResult> {
  const { preferPickIndex = false, isOffline = false, cachedLists } = options;

  if (preferPickIndex && !isStale && items.length > 0) {
    const picked = items[Math.min(pickIndex, items.length - 1)];

    if (picked) {
      return { product: picked, matchedTerm: false };
    }
  }

  if (isOffline && term) {
    const pool = [...collectEligibleCached(cachedLists, categoryIds), ...(!isStale ? items.filter(isPosSellableProduct) : [])];
    const exactRes = exactMatchToResult(resolveExactProductMatch(pool, term));

    if (exactRes) {
      return exactRes;
    }

    const picked = !isStale && items.length > 0 ? items[Math.min(pickIndex, items.length - 1)] : undefined;

    return picked && isPosSellableProduct(picked)
      ? { product: picked, matchedTerm: false }
      : { product: null, matchedTerm: false, failed: true };
  }

  if (!isStale) {
    const exactLocal = exactMatchToResult(resolveExactProductMatch(items, term));

    if (exactLocal) {
      return exactLocal;
    }
  }

  if (term && (term !== debouncedTerm || isStale)) {
    const fresh = await fetchMastersSearch<SearchProductHit>('products', term, 16, 0, { posSellable: true, categoryIds }).catch(() => null);

    if (fresh) {
      const exactFresh = exactMatchToResult(resolveExactProductMatch(fresh.items, term));

      if (exactFresh) {
        return exactFresh;
      }

      return fresh.items.length === 1 && fresh.items[0]
        ? { product: fresh.items[0], matchedTerm: false }
        : { product: null, matchedTerm: false, failed: true };
    }

    const fallbackPool = [...collectEligibleCached(cachedLists, categoryIds), ...(!isStale ? items.filter(isPosSellableProduct) : [])];
    const fallback = resolveExactProductMatch(fallbackPool, term);

    return fallback.status === 'unique'
      ? { product: fallback.product, matchedTerm: true }
      : { product: null, matchedTerm: false, failed: true };
  }

  if (isStale) {
    return { product: null, matchedTerm: false, failed: Boolean(term) };
  }

  const picked = items[Math.min(pickIndex, Math.max(items.length - 1, 0))];

  return picked
    ? { product: picked, matchedTerm: false }
    : { product: null, matchedTerm: false, failed: Boolean(term) };
}

/* Typed names need a tap; only exact or single hits auto-add */
export function pickHandheldHit(items: SearchProductHit[], term: string): SearchProductHit | undefined {
  const exact = resolveExactProductMatch(items, term);

  if (exact.status === 'unique') {
    return exact.product;
  }

  if (exact.status === 'ambiguous') {
    return undefined;
  }

  return items.length === 1 ? items[0] : undefined;
}

export function searchCachedProducts(
  lists: SearchProductHit[][],
  term: string,
  limit: number,
  categoryIds: string[] = []
): SearchProductHit[] {
  const needle = term.trim().toLowerCase();
  const eligible = collectEligibleCached(lists, categoryIds);

  if (!needle) {
    return eligible.slice(0, limit);
  }

  const exact: SearchProductHit[] = [];
  const partial: SearchProductHit[] = [];

  for (const prod of eligible) {
    const haystack = `${prod.name} ${prod.code} ${prod.sku ?? ''} ${prod.barcode ?? ''}`.toLowerCase();

    if (isExactProductCode(prod, needle)) {
      exact.push(prod);
    } else if (haystack.includes(needle)) {
      partial.push(prod);
    }
  }

  return [...exact, ...partial].slice(0, limit);
}
