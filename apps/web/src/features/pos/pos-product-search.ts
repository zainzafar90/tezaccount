import type { QueryClient } from '@tanstack/react-query';
import { fetchMastersSearch, type MastersSearchResponse, type SearchProductHit } from '../masters/masters-search.api';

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

export function cachedPosProductLists(qc: QueryClient): SearchProductHit[][] {
  return qc
    .getQueriesData<MastersSearchResponse<SearchProductHit>>({ queryKey: ['masters-search', 'products'] })
    .map(([, page]) => page?.items ?? []);
}

export function isExactProductCode(p: SearchProductHit, needle: string): boolean {
  return (
    p.code.toLowerCase() === needle
    || (p.sku ?? '').toLowerCase() === needle
    || (p.barcode ?? '').toLowerCase() === needle
  );
}

export function findExactBarcodeHit(items: SearchProductHit[], term: string): SearchProductHit | undefined {
  const needle = term.trim().toLowerCase();

  if (!needle) {
    return undefined;
  }

  return items.find((p) => isExactProductCode(p, needle));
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

  if (isOffline && term) {
    const cachedHit = findCachedExactHit(cachedLists, term, categoryIds) ?? (!isStale ? findExactBarcodeHit(items, term) : undefined);

    if (cachedHit) {
      return { product: cachedHit, matchedTerm: true };
    }

    if (!isStale && items.length > 0) {
      const picked = items[Math.min(pickIndex, items.length - 1)];

      if (picked) {
        return { product: picked, matchedTerm: false };
      }
    }

    return { product: null, matchedTerm: false, failed: true };
  }

  if (!isStale) {
    const exactLocal = findExactBarcodeHit(items, term);

    if (exactLocal) {
      return { product: exactLocal, matchedTerm: true };
    }
  }

  if (term && (term !== debouncedTerm || isStale)) {
    const fresh = await fetchMastersSearch<SearchProductHit>('products', term, 16, 0, { posSellable: true, categoryIds }).catch(() => null);

    if (fresh) {
      const exactFresh = findExactBarcodeHit(fresh.items, term);

      if (exactFresh) {
        return { product: exactFresh, matchedTerm: true };
      }

      if (fresh.items.length === 1 && fresh.items[0]) {
        return { product: fresh.items[0], matchedTerm: false };
      }

      return { product: null, matchedTerm: false, failed: true };
    }

    const fallback = findCachedExactHit(cachedLists, term, categoryIds) ?? (!isStale ? findExactBarcodeHit(items, term) : undefined);

    return fallback
      ? { product: fallback, matchedTerm: true }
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
  const exact = findExactBarcodeHit(items, term);

  if (exact) {
    return exact;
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
  const allowed = categoryIds.length > 0 ? new Set(categoryIds) : null;
  const exact: SearchProductHit[] = [];
  const partial: SearchProductHit[] = [];
  const seen = new Set<string>();

  for (const prod of lists.flat()) {
    if (seen.has(prod.id)) {
      continue;
    }

    if (prod.productType !== 'service' && prod.stockOnHand <= 0) {
      continue;
    }

    if (allowed && (!prod.categoryId || !allowed.has(prod.categoryId))) {
      continue;
    }

    if (!needle) {
      seen.add(prod.id);
      partial.push(prod);
      continue;
    }

    const haystack = `${prod.name} ${prod.code} ${prod.sku ?? ''} ${prod.barcode ?? ''}`.toLowerCase();

    if (isExactProductCode(prod, needle)) {
      seen.add(prod.id);
      exact.push(prod);
    } else if (haystack.includes(needle)) {
      seen.add(prod.id);
      partial.push(prod);
    }
  }

  return [...exact, ...partial].slice(0, limit);
}
