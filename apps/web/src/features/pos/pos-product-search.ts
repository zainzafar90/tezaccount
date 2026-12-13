import { fetchMastersSearch, type SearchProductHit } from '../masters/masters-search.api';

export interface PosSearchHit {
  product: SearchProductHit;
  matchedTerm: boolean;
}

export function findExactBarcodeHit(items: SearchProductHit[], term: string): SearchProductHit | undefined {
  const needle = term.trim().toLowerCase();

  if (!needle) {
    return undefined;
  }

  return items.find((p) => p.code.toLowerCase() === needle || (p.sku ?? '').toLowerCase() === needle);
}

/* Scanners submit before the debounced query settles */
export async function resolvePosSearchHit(
  items: SearchProductHit[],
  term: string,
  debouncedTerm: string,
  categoryIds: string[],
  pickIndex: number,
  isStale = false
): Promise<PosSearchHit | null> {
  if (!isStale) {
    const exactLocal = findExactBarcodeHit(items, term);

    if (exactLocal) {
      return { product: exactLocal, matchedTerm: true };
    }
  }

  if (term && (term !== debouncedTerm || isStale)) {
    const fresh = await fetchMastersSearch<SearchProductHit>('products', term, 16, 0, { posSellable: true, categoryIds }).catch(() => null);
    const hit = fresh ? (findExactBarcodeHit(fresh.items, term) ?? (fresh.items.length === 1 ? fresh.items[0] : undefined)) : undefined;

    return hit ? { product: hit, matchedTerm: true } : null;
  }

  if (isStale) {
    return null;
  }

  const picked = items[Math.min(pickIndex, Math.max(items.length - 1, 0))];

  return picked ? { product: picked, matchedTerm: false } : null;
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
