import { describe, expect, it } from 'vitest';
import {
  applyLocalSaleStock,
  availableStockQty,
  canAddMore,
  isOutOfStock,
  MAX_CATALOG_QTY,
  stockBlockReason,
} from './catalog-stock';
import type { CatalogProduct } from './catalog.types';

function item(id: string, stockOnHand: number, extra: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id,
    code: id.toUpperCase(),
    sku: null,
    barcode: null,
    name: `Product ${id}`,
    priceMinor: '55000',
    itemDiscountBps: 0,
    stockOnHand,
    isService: false,
    ...extra,
  };
}

describe('catalog stock rules', () => {
  it('treats zero and fractional-below-one stock as out of stock, while services stay unlimited', () => {
    const empty = item('p1', 0);
    const fractional = item('p2', 0.5);
    const stocked = item('p3', 3.8);
    const service = item('srv', 0, { isService: true });

    expect(isOutOfStock(empty)).toBe(true);
    expect(isOutOfStock(fractional)).toBe(true);
    expect(availableStockQty(stocked)).toBe(3);
    expect(isOutOfStock(service)).toBe(false);
    expect(availableStockQty(service)).toBe(MAX_CATALOG_QTY);
    expect(canAddMore(stocked, 2)).toBe(true);
    expect(canAddMore(stocked, 3)).toBe(false);
    expect(stockBlockReason(empty, 0)).toBe('Product p1 is out of stock');
    expect(stockBlockReason(stocked, 3)).toBe('Only 3 in stock for Product p3');
    expect(stockBlockReason(stocked, 2)).toBeNull();
  });

  it('deducts pending, syncing, and unreflected synced sales immediately without double-deducting after delta refresh', () => {
    const catalog = [
      item('p1', 5),
      item('p2', 1),
      item('srv', 0, { isService: true }),
    ];
    const sales = [
      { status: 'pending' as const, lines: [{ productId: 'p1', qty: 2 }] },
      { status: 'syncing' as const, lines: [{ productId: 'p2', qty: 1 }, { productId: 'srv', qty: 4 }] },
      { status: 'synced' as const, syncedAt: 2_000, lines: [{ productId: 'p1', qty: 1 }] },
      { status: 'synced' as const, syncedAt: 900, lines: [{ productId: 'p1', qty: 3 }] },
      { status: 'rejected' as const, lines: [{ productId: 'p1', qty: 2 }] },
    ];

    /* Before delta refresh (catalog saved at 1_000): pending(2) + newer synced(1) = 3 deducted */
    const beforeRefresh = applyLocalSaleStock(catalog, sales, 1_000);

    expect(beforeRefresh.find((p) => p.id === 'p1')?.stockOnHand).toBe(2);
    expect(beforeRefresh.find((p) => p.id === 'p2')?.stockOnHand).toBe(0);
    expect(beforeRefresh.find((p) => p.id === 'srv')?.stockOnHand).toBe(0);

    /* After delta refresh started at 2_000 (same ms or later): synced sale at 2_000 is no longer deducted */
    const afterRefresh = applyLocalSaleStock([item('p1', 4), item('p2', 0)], [
      { status: 'synced' as const, syncedAt: 2_000, lines: [{ productId: 'p1', qty: 1 }] },
    ], 2_000);

    expect(afterRefresh.find((p) => p.id === 'p1')?.stockOnHand).toBe(4);
    expect(afterRefresh.find((p) => p.id === 'p2')?.stockOnHand).toBe(0);
  });
});
