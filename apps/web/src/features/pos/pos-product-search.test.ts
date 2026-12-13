import { describe, expect, it } from 'vitest';
import type { SearchProductHit } from '../masters/masters-search.api';
import { resolvePosSearchHit } from './pos-product-search';

function makeProduct(id: string, code: string, name: string, categoryId: string | null = null): SearchProductHit {
  return {
    id,
    code,
    sku: code,
    name,
    productType: 'inventory',
    categoryId,
    defaultBusinessUnitId: null,
    salePrice: 100,
    salePriceMinor: '10000',
    purchaseCost: 50,
    lowStockThreshold: 2,
    stockOnHand: 10,
    lots: [],
    status: 'active',
  };
}

describe('resolvePosSearchHit', () => {
  it('respects explicit ArrowDown keyboard selection over an exact barcode match', async () => {
    const p1 = makeProduct('p1', '0011', 'Cable 0011');
    const p2 = makeProduct('p2', '00112', 'Cable 00112');
    const result = await resolvePosSearchHit([p1, p2], '0011', '0011', [], 1, false, { preferPickIndex: true });

    expect(result.product?.id).toBe('p2');
    expect(result.matchedTerm).toBe(false);
  });

  it('marks exact barcode matches with matchedTerm=true and resolves cached barcodes offline', async () => {
    const p1 = makeProduct('p1', '0011', 'Cable 0011', 'cat-a');
    const onlineExact = await resolvePosSearchHit([p1], '0011', '0011', [], 0, false);

    expect(onlineExact.product?.id).toBe('p1');
    expect(onlineExact.matchedTerm).toBe(true);

    const offlineHit = await resolvePosSearchHit([], '0011', '', ['cat-a'], 0, true, {
      isOffline: true,
      cachedLists: [[p1]],
    });

    expect(offlineHit.product?.id).toBe('p1');
    expect(offlineHit.matchedTerm).toBe(true);

    const offlineMiss = await resolvePosSearchHit([], '9999', '', ['cat-a'], 0, true, {
      isOffline: true,
      cachedLists: [[p1]],
    });

    expect(offlineMiss.product).toBeNull();
    expect(offlineMiss.failed).toBe(true);
  });
});
