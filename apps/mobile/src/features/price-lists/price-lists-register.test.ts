import { describe, expect, it } from 'vitest';
import {
  formatCatalogDecimal,
  nextPageOffset,
  priceListBadge,
  priceListCountsLabel,
  priceListCustomersPath,
  priceListDetailPath,
  priceListProductsPath,
  priceListRateDetail,
  priceListsPath,
} from './price-lists-register';

const LIST_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('price lists register helpers', () => {
  it('builds detail and paged paths with customOnly and assignedOnly filters', () => {
    expect(priceListsPath('  Dealer ', 30)).toBe('/api/inventory/price-lists?limit=30&offset=30&q=Dealer');
    expect(priceListDetailPath(LIST_ID)).toBe(`/api/inventory/price-lists/${LIST_ID}`);
    expect(priceListProductsPath(LIST_ID, 'panel', 0)).toBe(`/api/inventory/price-lists/${LIST_ID}/products?limit=30&offset=0&customOnly=1&q=panel`);
    expect(priceListCustomersPath(LIST_ID, 'noori', 30)).toBe(`/api/inventory/price-lists/${LIST_ID}/customers?limit=30&offset=30&assignedOnly=1&q=noori`);
    expect(() => priceListDetailPath('bad-id')).toThrow();
    expect(() => priceListCustomersPath('bad-id', '', 0)).toThrow();
  });

  it('computes pagination offsets cleanly', () => {
    expect(nextPageOffset(30, 65, 0)).toBe(30);
    expect(nextPageOffset(30, 60, 30)).toBeUndefined();
    expect(nextPageOffset(0, 60, 0)).toBeUndefined();
  });

  it('formats badges, counts, and custom rate captions', () => {
    expect(priceListBadge({ status: 'active', isDefault: true })).toEqual({ label: 'Default', tone: 'ok' });
    expect(priceListBadge({ status: 'active', isDefault: false })).toEqual({ label: 'Active', tone: 'info' });
    expect(priceListBadge({ status: 'inactive', isDefault: true })).toEqual({ label: 'Archived', tone: 'neutral' });
    expect(priceListCountsLabel(1, 1)).toBe('1 rate · 1 customer');
    expect(priceListCountsLabel(4, 12)).toBe('4 rates · 12 customers');
    expect(formatCatalogDecimal('1200.50')).toBe('PKR 1,200.50');
    expect(priceListRateDetail({ code: 'SKU-1', salePrice: '1200.00', overrideDiscounts: false })).toBe('SKU-1 · Base PKR 1,200.00');
    expect(priceListRateDetail({ code: 'SKU-1', salePrice: '1200.00', overrideDiscounts: true })).toBe('SKU-1 · Base PKR 1,200.00 · No extra discount');
  });
});
