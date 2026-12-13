import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import * as mastersSearchApi from '../masters/masters-search.api';
import type { SearchProductHit } from '../masters/masters-search.api';
import { offlineEnqueueErrorKey } from './pos-checkout-payload';
import { cachedPosProductLists, expandCategorySubtree, paginateCachedCatalogPage } from './pos-offline-catalog';
import { pickHandheldHit, resolvePosSearchHit, searchCachedProducts } from './pos-product-search';

function makeProduct(id: string, code: string, name: string, extra: Partial<SearchProductHit> = {}): SearchProductHit {
  return {
    id, code, sku: code, barcode: null, name, productType: 'inventory', categoryId: null,
    defaultBusinessUnitId: null, salePrice: 100, salePriceMinor: '10000', purchaseCost: 50,
    lowStockThreshold: 2, stockOnHand: 10, lots: [], status: 'active', ...extra,
  };
}

describe('resolvePosSearchHit & offline guards', () => {
  it('respects explicit ArrowDown keyboard selection over an exact barcode match', async () => {
    const p1 = makeProduct('p1', '0011', 'Cable 0011');
    const p2 = makeProduct('p2', '00112', 'Cable 00112');
    const result = await resolvePosSearchHit([p1, p2], '0011', '0011', [], 1, false, { preferPickIndex: true });

    expect(result.product?.id).toBe('p2');
    expect(result.matchedTerm).toBe(false);
  });

  it('matches genuine product barcodes as exact hits and ranks exact cached matches before pagination', async () => {
    const withBarcode = makeProduct('pb', 'WID-A', 'Widget A', { barcode: '12345' });
    const exactBarcode = await resolvePosSearchHit([withBarcode], '12345', '12345', [], 0, false);

    expect(exactBarcode.product?.id).toBe('pb');
    expect(exactBarcode.matchedTerm).toBe(true);

    const prefixed = Array.from({ length: 16 }, (_, idx) => makeProduct(`p-${idx}`, `AB${idx}`, `Item AB${idx}`));
    const exactCode = makeProduct('p-exact', 'AB', 'Exact AB');
    const cached = searchCachedProducts([[...prefixed, exactCode]], 'AB', 16);

    expect(cached[0]?.id).toBe('p-exact');
  });

  it('surfaces unsuccessful online scans, rejects unsettled partial scanner hits, and blocks offline stale/unknown scans', async () => {
    const fetchSpy = vi.spyOn(mastersSearchApi, 'fetchMastersSearch')
      .mockResolvedValueOnce({ type: 'products', query: 'MISSING', total: 0, limit: 16, offset: 0, items: [] })
      .mockResolvedValueOnce({
        type: 'products', query: '1234', total: 1, limit: 16, offset: 0,
        items: [makeProduct('p-12345', 'SKU-12345', 'Item 12345', { barcode: '12345' })],
      });
    const onlineMiss = await resolvePosSearchHit([], 'MISSING', '', [], 0, true, { isOffline: false });
    const partialScan = await resolvePosSearchHit([], '1234', '', [], 0, true, { isOffline: false });

    expect(onlineMiss.product).toBeNull();
    expect(onlineMiss.failed).toBe(true);
    expect(partialScan.product).toBeNull();
    expect(partialScan.failed).toBe(true);
    fetchSpy.mockRestore();

    const p1 = makeProduct('p1', 'ABC', 'Item ABC', { categoryId: 'cat-a' });
    const offlineHit = await resolvePosSearchHit([], 'ABC', '', ['cat-a'], 0, true, {
      isOffline: true, cachedLists: [[p1]],
    });

    expect(offlineHit.product?.id).toBe('p1');
    expect(offlineHit.matchedTerm).toBe(true);

    const offlineUnknown = await resolvePosSearchHit([], 'ZZZ', 'ZZZ', [], 0, false, {
      isOffline: true, cachedLists: [[p1]],
    });

    expect(offlineUnknown.product).toBeNull();
    expect(offlineUnknown.failed).toBe(true);
  });

  it('rejects ambiguous cross-field barcode/code collisions and excludes archived products from offline cache', async () => {
    const prodA = makeProduct('pa', 'AAA', 'Product A', { barcode: 'XYZ' });
    const prodB = makeProduct('pb', 'XYZ', 'Product B', { barcode: '999' });
    const collision = await resolvePosSearchHit([prodA, prodB], 'XYZ', 'XYZ', [], 0, false);

    expect(collision.product).toBeNull();
    expect(collision.failed).toBe(true);

    const explicitPick = await resolvePosSearchHit([prodA, prodB], 'XYZ', 'XYZ', [], 1, false, { preferPickIndex: true });

    expect(explicitPick.product?.id).toBe('pb');

    const archived = makeProduct('arch', 'OLD-1', 'Archived Part', { status: 'archived', stockOnHand: 5 });
    const cached = searchCachedProducts([[archived]], 'OLD-1', 16);

    expect(cached).toHaveLength(0);

    const offlineArchived = await resolvePosSearchHit([], 'OLD-1', '', [], 0, true, {
      isOffline: true, cachedLists: [[archived]],
    });

    expect(offlineArchived.product).toBeNull();
    expect(offlineArchived.failed).toBe(true);

    const c1 = makeProduct('c1', '0011', 'Item 0011');
    const c2 = makeProduct('c2', '00112', 'Item 00112');
    const offlinePartial = await resolvePosSearchHit([c1, c2], '001', '001', [], 0, false, {
      isOffline: true, cachedLists: [[c1, c2]],
    });

    expect(offlinePartial.product).toBeNull();
    expect(offlinePartial.failed).toBe(true);

    const newerPrice = makeProduct('c1', '0011', 'Item 0011', { salePrice: 80, salePriceMinor: '8000' });
    const freshFirst = searchCachedProducts([[newerPrice], [c1]], '0011', 16);

    expect(freshFirst[0]?.salePriceMinor).toBe('8000');
  });

  it('blocks frozen underpaid, zero-total, schema-invalid, and aggregate-gross-overflow submissions before offline enqueue', () => {
    const prodA = '00000000-0000-4000-8000-000000000001';
    const prodB = '00000000-0000-4000-8000-000000000002';
    const basePayload = {
      saleDate: '2026-12-13',
      paymentMode: 'cash',
      clientOfflineId: 'off-retry-1',
      capturedOffline: true as const,
      acceptedQuote: {
        priceListId: null,
        totalMinor: '10000',
        lines: [{ productId: prodA, unitPriceMinor: '10000', discountMinor: '0', lineTotalMinor: '10000' }],
      },
      lines: [{ productId: prodA, qty: 1, taxRatePct: 0 }],
    };

    expect(offlineEnqueueErrorKey({ ...basePayload, tenderedMajor: '50.00' }, 100)).toBe('cart.invalidAmountHint');
    expect(offlineEnqueueErrorKey({ ...basePayload, tenderedMajor: '100.00' }, 100)).toBeNull();
    expect(offlineEnqueueErrorKey({ ...basePayload, notes: 'x'.repeat(501) }, 100)).toBe('cart.invalidAmountHint');
    expect(offlineEnqueueErrorKey({ ...basePayload, discountType: 'amount', discountValue: 100_000_001 }, 100)).toBe('cart.invalidAmountHint');
    expect(offlineEnqueueErrorKey({
      ...basePayload,
      discountType: 'pct',
      discountValue: 50,
      acceptedQuote: {
        priceListId: null,
        totalMinor: '5000000000000000000',
        lines: [
          { productId: prodA, unitPriceMinor: '5000000000000000', discountMinor: '2500000000000000000', lineTotalMinor: '2500000000000000000' },
          { productId: prodB, unitPriceMinor: '5000000000000000', discountMinor: '2500000000000000000', lineTotalMinor: '2500000000000000000' },
        ],
      },
      lines: [
        { productId: prodA, qty: 1000, unitPriceMajor: '50000000000000', taxRatePct: 0 },
        { productId: prodB, qty: 1000, unitPriceMajor: '50000000000000', taxRatePct: 0 },
      ],
    }, 50_000_000_000_000)).toBe('cart.invalidAmountHint');
    expect(offlineEnqueueErrorKey({
      ...basePayload,
      acceptedQuote: { ...basePayload.acceptedQuote, totalMinor: '0' },
    }, 0)).toBe('cart.zeroTotalPaidBlocked');
  });

  it('requires unique exact match for offline handheld scans and expands category subtrees with full offline pagination', async () => {
    const barcodeProd = makeProduct('p-long', 'SKU-L', 'Long Barcode Item', { barcode: '123456' });

    expect(pickHandheldHit([barcodeProd], '1234', true)).toBeUndefined();
    expect(pickHandheldHit([barcodeProd], '123456', true)?.id).toBe('p-long');
    expect(pickHandheldHit([barcodeProd], '1234', false)?.id).toBe('p-long');

    const tree = [
      { id: 'cat-root', parentId: null },
      { id: 'cat-child', parentId: 'cat-root' },
      { id: 'cat-grand', parentId: 'cat-child' },
      { id: 'cat-other', parentId: null },
    ];
    const expanded = expandCategorySubtree(['cat-root'], tree);

    expect(expanded.sort()).toEqual(['cat-child', 'cat-grand', 'cat-root']);

    const grandProd = makeProduct('p-grand', 'G-1', 'Grandchild Item', { categoryId: 'cat-grand', barcode: '998877' });
    const otherProd = makeProduct('p-other', 'O-1', 'Other Item', { categoryId: 'cat-other' });
    const offlineCatScan = await resolvePosSearchHit([], '998877', '', ['cat-root'], 0, true, {
      isOffline: true,
      cachedLists: [[grandProd, otherProd]],
      offlineCategoryIds: expanded,
    });

    expect(offlineCatScan.product?.id).toBe('p-grand');

    const many = Array.from({ length: 48 }, (_, i) => makeProduct(`p-${i}`, `C-${i}`, `Item ${i}`, { categoryId: 'cat-child' }));
    const page0 = paginateCachedCatalogPage([many], '', 24, 0, expanded);
    const page1 = paginateCachedCatalogPage([many], '', 24, 1, expanded);
    const clamped = paginateCachedCatalogPage([many], '', 24, 5, expanded);

    expect(page0.total).toBe(48);
    expect(page0.items).toHaveLength(24);
    expect(page1.items).toHaveLength(24);
    expect(page1.items[0]?.id).toBe('p-24');
    expect(clamped.activePage).toBe(1);

    const qc = new QueryClient();
    const branchAProd = makeProduct('p-a', 'BR-A', 'Branch A Exclusive', { stockOnHand: 5 });
    const branchBProd = makeProduct('p-b', 'BR-B', 'Branch B Exclusive', { stockOnHand: 3 });

    qc.setQueryData(['masters-search', 'products', 'branch-a', '', 24, 0, 0, 1, '', ''], {
      type: 'products', query: '', total: 1, limit: 24, offset: 0, items: [branchAProd],
    });
    qc.setQueryData(['masters-search', 'products', 'branch-b', '', 24, 0, 0, 1, '', ''], {
      type: 'products', query: '', total: 1, limit: 24, offset: 0, items: [branchBProd],
    });

    expect(cachedPosProductLists(qc, 'branch-b').flat().map((p) => p.id)).toEqual(['p-b']);
    expect(cachedPosProductLists(qc, 'branch-a').flat().map((p) => p.id)).toEqual(['p-a']);
  });
});
