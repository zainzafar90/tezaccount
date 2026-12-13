import { fetchMastersSearch, type SearchProductHit } from '../masters/masters-search.api';
import {
  cachedPosProductLists,
  collectEligibleCached,
  expandCategorySubtree,
  isExactProductCode,
  isPosSellableProduct,
  paginateCachedProducts,
  searchCachedProducts,
} from './pos-offline-catalog';

export {
  cachedPosProductLists,
  expandCategorySubtree,
  isExactProductCode,
  isPosSellableProduct,
  paginateCachedProducts,
  searchCachedProducts,
};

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
  offlineCategoryIds?: string[];
}

type ExactMatchLookup = { status: 'none' } | { status: 'unique'; product: SearchProductHit } | { status: 'ambiguous' };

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
  const { preferPickIndex = false, isOffline = false, cachedLists, offlineCategoryIds } = options;
  const cacheCategoryIds = offlineCategoryIds ?? categoryIds;

  if (preferPickIndex && !isStale && items.length > 0) {
    const picked = items[Math.min(pickIndex, items.length - 1)];

    if (picked && (!isOffline || isPosSellableProduct(picked))) {
      return { product: picked, matchedTerm: false };
    }
  }

  if (isOffline && term) {
    const pool = [...collectEligibleCached(cachedLists, cacheCategoryIds), ...(!isStale ? items.filter(isPosSellableProduct) : [])];
    const exactRes = exactMatchToResult(resolveExactProductMatch(pool, term));

    return exactRes ?? { product: null, matchedTerm: false, failed: true };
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

    const fallbackPool = [...collectEligibleCached(cachedLists, cacheCategoryIds), ...(!isStale ? items.filter(isPosSellableProduct) : [])];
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

/* Offline handheld requires exact match; online single hit auto-adds */
export function pickHandheldHit(items: SearchProductHit[], term: string, requireExact = false): SearchProductHit | undefined {
  const exact = resolveExactProductMatch(items, term);

  if (exact.status === 'unique') {
    return exact.product;
  }

  if (exact.status === 'ambiguous' || requireExact) {
    return undefined;
  }

  return items.length === 1 ? items[0] : undefined;
}
