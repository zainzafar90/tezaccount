import { describe, expect, it, vi } from 'vitest';
import type { SearchProductHit } from '../masters/masters-search.api';
import * as mastersSearchApi from '../masters/masters-search.api';
import { findExactBarcodeHit, pickHandheldHit, resolvePosSearchHit, searchCachedProducts } from './pos-product-search';

function product(id: string, name: string, code: string, stockOnHand = 5, productType = 'stock'): SearchProductHit {
  return { id, name, code, sku: null, stockOnHand, productType, salePrice: 100 } as unknown as SearchProductHit;
}

const charger = product('p1', 'Fast Charger 35W', 'ACC-35W');
const cable = product('p2', 'Charger Cable', 'ACC-CBL');
const panel = product('p3', 'iPhone 13 Panel', 'PNL-13', 0);
const service = product('p4', 'Screen Fitting Labor', 'SRV-FIT', 0, 'service');

describe('findExactBarcodeHit', () => {
  it('matches code case-insensitively and ignores blank terms', () => {
    expect(findExactBarcodeHit([charger, cable], 'acc-cbl')).toBe(cable);
    expect(findExactBarcodeHit([charger], '  ')).toBeUndefined();
  });
});

describe('pickHandheldHit', () => {
  it('adds on an exact code or a single result, never on an ambiguous name', () => {
    expect(pickHandheldHit([charger, cable], 'ACC-35W')).toBe(charger);
    expect(pickHandheldHit([cable], 'cable')).toBe(cable);
    expect(pickHandheldHit([charger, cable], 'charger')).toBeUndefined();
  });
});

describe('resolvePosSearchHit', () => {
  it('refuses stale placeholder results and fetches fresh results with exact or single-match guard', async () => {
    const spy = vi.spyOn(mastersSearchApi, 'fetchMastersSearch').mockResolvedValueOnce({
      type: 'products', query: 'SRV-FIT', total: 1, limit: 16, offset: 0, items: [service],
    });
    const hit = await resolvePosSearchHit([charger], 'SRV-FIT', 'SRV-FIT', [], 0, true);

    expect(spy).toHaveBeenCalledWith('products', 'SRV-FIT', 16, 0, { posSellable: true, categoryIds: [] });
    expect(hit?.product.id).toBe('p4');

    spy.mockResolvedValueOnce({
      type: 'products', query: 'charger', total: 2, limit: 16, offset: 0, items: [charger, cable],
    });
    const ambiguous = await resolvePosSearchHit([], 'charger', '', [], 0, true);

    expect(ambiguous).toBeNull();
    spy.mockRestore();
  });
});

describe('searchCachedProducts', () => {
  it('searches cached pages by name or code, drops duplicates and out-of-stock physical items while keeping services', () => {
    const hits = searchCachedProducts([[charger, panel, service], [charger, cable]], 'charger', 10);

    expect(hits.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(searchCachedProducts([[panel]], 'panel', 10)).toEqual([]);
    expect(searchCachedProducts([[service]], 'fitting', 10).map((p) => p.id)).toEqual(['p4']);
    expect(searchCachedProducts([[charger, cable]], 'acc', 1)).toHaveLength(1);
    expect(searchCachedProducts([[charger]], ' ', 10)).toEqual([]);
  });
});
