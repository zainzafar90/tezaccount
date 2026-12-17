import { describe, expect, it } from 'vitest';
import { buildCatalogIndex, findByScan, isSellable, mergeCatalogDelta, searchCatalog, toCatalogProduct } from './catalog-search';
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

  it('only keeps active sellable products with a valid price and merges delta updates & removals', () => {
    expect(isSellable(hit)).toBe(true);
    expect(isSellable({ ...hit, stockOnHand: 0 })).toBe(false);
    expect(isSellable({ ...hit, productType: 'service', stockOnHand: 0 })).toBe(true);
    expect(isSellable({ ...hit, status: 'archived' })).toBe(false);
    expect(isSellable({ ...hit, salePriceMinor: '-5' })).toBe(false);

    const initial = mergeCatalogDelta([], [hit, { ...hit, id: 'p10', code: 'SRV', productType: 'service', stockOnHand: 0 }], true);

    expect(initial.map((p) => p.id)).toEqual(['p9', 'p10']);

    const afterDelta = mergeCatalogDelta(initial, [{ ...hit, stockOnHand: 0 }], false);

    expect(afterDelta.map((p) => p.id)).toEqual(['p10']);
  });

  it('handles Product Family SKUs with distinct prices, token search, and barcode scans', () => {
    const familyHits: Array<ProductSearchHit & { familyId: string; optionValues: Record<string, string> }> = [
      {
        id: 'pf1', code: 'POLO-RED-S', sku: 'POLO-RED-S', barcode: '8964009001',
        name: 'Cotton Polo — Red / S', productType: 'stock', salePrice: 1500, salePriceMinor: '150000',
        itemDiscountBps: 0, stockOnHand: 8, status: 'active',
        familyId: 'fam-1', optionValues: { Color: 'Red', Size: 'S' },
      },
      {
        id: 'pf2', code: 'POLO-RED-XL', sku: 'POLO-RED-XL', barcode: '8964009002',
        name: 'Cotton Polo — Red / XL', productType: 'stock', salePrice: 1800, salePriceMinor: '180000',
        itemDiscountBps: 0, stockOnHand: 4, status: 'active',
        familyId: 'fam-1', optionValues: { Color: 'Red', Size: 'XL' },
      },
    ];
    const mapped = familyHits.filter(isSellable).map(toCatalogProduct);
    const familyIndex = buildCatalogIndex(mapped);

    expect(mapped.map((p) => p.priceMinor)).toEqual(['150000', '180000']);
    expect(searchCatalog(familyIndex, 'polo xl red').map((p) => p.id)).toEqual(['pf2']);
    expect(findByScan(familyIndex, '8964009002')?.priceMinor).toBe('180000');
  });
});
