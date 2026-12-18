import { describe, expect, it } from 'vitest';
import { MAX_POS_LINE_QTY } from './pos-cart-lines';
import { availablePosStock, cartLineStockCapHit, isPosOutOfStock, posStockBlock } from './pos-stock';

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
});
