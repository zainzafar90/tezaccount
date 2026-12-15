import { describe, expect, it } from 'vitest';
import { buildCatalogIndex, findByScan, isSellable, searchCatalog, toCatalogProduct } from './catalog-search';
import type { CatalogProduct, ProductSearchHit } from './catalog.types';

function product(id: string, name: string, codes: Partial<Pick<CatalogProduct, 'code' | 'sku' | 'barcode'>> = {}): CatalogProduct {
  return {
    id,
    name,
    code: codes.code ?? id.toUpperCase(),
    sku: codes.sku ?? null,
    barcode: codes.barcode ?? null,
    priceMinor: '45000',
    itemDiscountBps: 0,
    stockOnHand: 10,
    isService: false,
  };
}

const index = buildCatalogIndex([
  product('p1', 'Tubular Battery 185Ah', { barcode: '8964000110' }),
  product('p2', 'LED Bulb 18W', { barcode: '8964000141', sku: 'LED-18' }),
  product('p3', 'Battery Terminal Set'),
  product('p4', 'Solar Panel 585W Mono'),
]);

describe('searchCatalog', () => {
  it('puts exact code matches first, then names that start with the query', () => {
    expect(searchCatalog(index, 'battery').map((p) => p.id)).toEqual(['p3', 'p1']);
    expect(searchCatalog(index, 'led-18').map((p) => p.id)).toEqual(['p2']);
  });

  it('matches every word in any order and returns everything for an empty query', () => {
    expect(searchCatalog(index, 'mono solar').map((p) => p.id)).toEqual(['p4']);
    expect(searchCatalog(index, '  ')).toHaveLength(4);
    expect(searchCatalog(index, 'inverter')).toEqual([]);
  });
});

describe('findByScan', () => {
  it('matches barcode, code or SKU exactly and ignores case and spaces', () => {
    expect(findByScan(index, ' 8964000141 ')?.id).toBe('p2');
    expect(findByScan(index, 'p3')?.id).toBe('p3');
    expect(findByScan(index, '896400014')).toBeNull();
    expect(findByScan(index, '')).toBeNull();
  });
});

describe('toCatalogProduct', () => {
  const hit: ProductSearchHit = {
    id: 'p9', code: 'EXT6', sku: null, name: 'Extension Board', productType: 'stock',
    salePrice: 1250.5, itemDiscountBps: 25_000, stockOnHand: 3, status: 'active',
  };

  it('prefers exact minor prices and falls back to exact decimal conversion', () => {
    expect(toCatalogProduct({ ...hit, salePriceMinor: '125099' }).priceMinor).toBe('125099');
    expect(toCatalogProduct(hit).priceMinor).toBe('125050');
  });

  it('clamps discounts and maps services', () => {
    expect(toCatalogProduct(hit).itemDiscountBps).toBe(10_000);
    expect(toCatalogProduct({ ...hit, productType: 'service' }).isService).toBe(true);
  });

  it('only keeps active products with a valid price', () => {
    expect(isSellable(hit)).toBe(true);
    expect(isSellable({ ...hit, status: 'archived' })).toBe(false);
    expect(isSellable({ ...hit, salePriceMinor: '-5' })).toBe(false);
  });
});
