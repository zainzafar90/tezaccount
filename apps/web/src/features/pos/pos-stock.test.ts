import { describe, expect, it } from 'vitest';
import type { SearchProductHit } from '../masters/masters-search.api';
import { MAX_POS_LINE_QTY } from './pos-cart-lines';
import {
  applyOfflineReservedStock,
  availablePosStock,
  cartLineStockCapHit,
  isPosOutOfStock,
  posStockBlock,
  reservedOfflineQtyById,
} from './pos-stock';

function hit(id: string, stockOnHand: number, productType = 'stock'): SearchProductHit {
  return {
    id, code: id.toUpperCase(), sku: null, barcode: null, name: `Item ${id}`, productType,
    categoryId: null, defaultBusinessUnitId: null, salePrice: 500, purchaseCost: 200,
    lowStockThreshold: 1, stockOnHand, lots: [], status: 'active',
  };
}

describe('Web POS stock guards', () => {
  it('treats zero and below-one fractional stock as out of stock while keeping services unlimited', () => {
    expect(isPosOutOfStock({ productType: 'stock', stockOnHand: 0 })).toBe(true);
    expect(isPosOutOfStock({ productType: 'stock', stockOnHand: 0.4 })).toBe(true);
    expect(availablePosStock({ productType: 'stock', stockOnHand: 4.9 })).toBe(4);
    expect(isPosOutOfStock({ productType: 'service', stockOnHand: 0 })).toBe(false);
    expect(availablePosStock({ productType: 'service', stockOnHand: 0 })).toBe(MAX_POS_LINE_QTY);
  });

  it('blocks out-of-stock adds and quantities exceeding available stock', () => {
    expect(posStockBlock({ productType: 'stock', stockOnHand: 0 }, 0, 1)).toEqual({ kind: 'out_of_stock', available: 0 });
    expect(posStockBlock({ productType: 'stock', stockOnHand: 3 }, 2, 1)).toBeNull();
    expect(posStockBlock({ productType: 'stock', stockOnHand: 3 }, 2, 2)).toEqual({ kind: 'exceeds_stock', available: 3 });
    expect(posStockBlock({ productType: 'service', stockOnHand: 0 }, 50, 10)).toBeNull();

    const cart = [{ productId: 'p1', name: 'Flex Cable', unitPrice: 550, qty: 2 }];
    const caps = new Map([['p1', 3]]);

    expect(cartLineStockCapHit(cart, caps, 'p1', 3)).toBeNull();
    expect(cartLineStockCapHit(cart, caps, 'p1', 4)).toEqual({ name: 'Flex Cable', available: 3 });
    expect(cartLineStockCapHit(cart, caps, 'p1', 1)).toBeNull();
  });

  it('deducts pending offline queued sales immediately while ignoring failed orders and services', () => {
    const reserved = reservedOfflineQtyById([
      { payload: { lines: [{ productId: 'p1', qty: 1 }, { productId: 'srv', qty: 2 }] } },
      { payload: { lines: [{ productId: 'p1', qty: 2 }] } },
      { failedMessage: 'Insufficient stock', payload: { lines: [{ productId: 'p1', qty: 5 }] } },
    ]);

    expect(reserved.get('p1')).toBe(3);

    const adjusted = applyOfflineReservedStock([hit('p1', 3), hit('p2', 4), hit('srv', 0, 'service')], reserved);

    expect(adjusted.find((p) => p.id === 'p1')?.stockOnHand).toBe(0);
    expect(adjusted.find((p) => p.id === 'p2')?.stockOnHand).toBe(4);
    expect(adjusted.find((p) => p.id === 'srv')?.stockOnHand).toBe(0);
  });
});
