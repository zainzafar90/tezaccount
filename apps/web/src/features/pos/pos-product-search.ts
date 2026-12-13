import type { QueryClient } from '@tanstack/react-query';
import { fetchMastersSearch, type MastersSearchResponse, type SearchProductHit } from '../masters/masters-search.api';
import type { PendingSearchHandle } from './use-pos-pending-search';

export function cachedPosProductLists(qc: QueryClient): SearchProductHit[][] {
  return qc
    .getQueriesData<MastersSearchResponse<SearchProductHit>>({ queryKey: ['masters-search', 'products'] })
    .map(([, page]) => page?.items ?? []);
}

export async function runPendingPosScan(params: {
  items: SearchProductHit[];
  term: string;
  debouncedTerm: string;
  categoryIds: string[];
  pickIndex: number;
  isStale: boolean;
  options: ResolvePosSearchOptions;
  pendingSearch?: PendingSearchHandle;
  onUnavailable?: () => void;
}): Promise<PosSearchHit | null> {
  const pending = params.pendingSearch?.begin();

  try {
    const hit = await resolvePosSearchHit(
      params.items, params.term, params.debouncedTerm, params.categoryIds, params.pickIndex, params.isStale, params.options
    );

    if (pending && !params.pendingSearch?.isCurrent(pending.cancelEpoch)) {
      return null;
    }

    if (!hit.product) {
      if (hit.failed && params.term) {
        params.onUnavailable?.();
      }

      return null;
    }

    return hit;
  } finally {
    if (pending) {
      params.pendingSearch?.end(pending.token);
    }
  }
}

export interface PosSearchHit {
  product: SearchProductHit;
  matchedTerm: boolean;
  failed?: false;
}

export interface PosSearchMiss {
  product: null;
  matchedTerm: false;
  failed: boolean;
}

export type PosSearchResult = PosSearchHit | PosSearchMiss;

export interface ResolvePosSearchOptions {
  preferPickIndex?: boolean;
  isOffline?: boolean;
  cachedLists?: SearchProductHit[][];
}

export function findExactBarcodeHit(items: SearchProductHit[], term: string): SearchProductHit | undefined {
  const needle = term.trim().toLowerCase();

  if (!needle) {
    return undefined;
  }

  return items.find((p) => p.code.toLowerCase() === needle || (p.sku ?? '').toLowerCase() === needle);
}

function findCachedExactHit(
  lists: SearchProductHit[][] | undefined,
  term: string,
  categoryIds: string[]
): SearchProductHit | undefined {
  if (!lists || lists.length === 0) {
    return undefined;
  }

  const allowed = categoryIds.length > 0 ? new Set(categoryIds) : null;
  const sellable = lists.flat().filter((p) => (
    (p.productType === 'service' || p.stockOnHand > 0)
    && (!allowed || (p.categoryId !== null && p.categoryId !== undefined && allowed.has(p.categoryId)))
  ));

  return findExactBarcodeHit(sellable, term);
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

  if (!isStale) {
    const exactLocal = findExactBarcodeHit(items, term);

    if (exactLocal) {
      return { product: exactLocal, matchedTerm: true };
    }
  }

  if (term && (term !== debouncedTerm || isStale)) {
    if (isOffline) {
      const cachedHit = findCachedExactHit(cachedLists, term, categoryIds) ?? findExactBarcodeHit(items, term);

      return cachedHit
        ? { product: cachedHit, matchedTerm: true }
        : { product: null, matchedTerm: false, failed: true };
    }

    let networkFailed = false;
    const fresh = await fetchMastersSearch<SearchProductHit>('products', term, 16, 0, { posSellable: true, categoryIds }).catch(() => {
      networkFailed = true;

      return null;
    });

    if (fresh) {
      const exactFresh = findExactBarcodeHit(fresh.items, term);

      if (exactFresh) {
        return { product: exactFresh, matchedTerm: true };
      }

      if (fresh.items.length === 1 && fresh.items[0]) {
        return { product: fresh.items[0], matchedTerm: false };
      }

      return { product: null, matchedTerm: false, failed: false };
    }

    const fallback = findCachedExactHit(cachedLists, term, categoryIds) ?? findExactBarcodeHit(items, term);

    return fallback
      ? { product: fallback, matchedTerm: true }
      : { product: null, matchedTerm: false, failed: networkFailed };
  }

  if (isStale) {
    return { product: null, matchedTerm: false, failed: false };
  }

  const picked = items[Math.min(pickIndex, Math.max(items.length - 1, 0))];

  return picked
    ? { product: picked, matchedTerm: false }
    : { product: null, matchedTerm: false, failed: false };
}

/* Typed names need a tap; only exact or single hits auto-add */
export function pickHandheldHit(items: SearchProductHit[], term: string): SearchProductHit | undefined {
  const exact = findExactBarcodeHit(items, term);

  if (exact) {
    return exact;
  }

  return items.length === 1 ? items[0] : undefined;
}

export function searchCachedProducts(lists: SearchProductHit[][], term: string, limit: number): SearchProductHit[] {
  const needle = term.trim().toLowerCase();
  const seen = new Map<string, SearchProductHit>();

  if (!needle) {
    return [];
  }

  for (const prod of lists.flat()) {
    const haystack = `${prod.name} ${prod.code} ${prod.sku ?? ''}`.toLowerCase();

    if (!seen.has(prod.id) && (prod.productType === 'service' || prod.stockOnHand > 0) && haystack.includes(needle)) {
      seen.set(prod.id, prod);
    }
  }

  return [...seen.values()].slice(0, limit);
}
