import { describe, expect, it } from 'vitest';
import type { SearchProductHit } from '../masters/masters-search.api';
import {
  addCartLine,
  changeCartLineQty,
  MAX_POS_LINE_QTY,
  removeCartLine,
  resolveLastAddedTarget,
  tryAddCartLine,
  tryChangeCartLineQty,
  trySetCartLineQty,
} from './pos-cart-lines';

const charger = { id: 'p1', name: 'Charger', salePrice: 2000 } as SearchProductHit;
const battery = { id: 'p2', name: 'Battery', salePrice: 2500 } as SearchProductHit;

describe('pos cart lines', () => {
  it('adds a new line, then increases qty for the same product', () => {
    const once = addCartLine([], charger, 1);
    const twice = addCartLine(once, charger, 3);

    expect(once).toEqual([{ productId: 'p1', name: 'Charger', unitPrice: 2000, qty: 1 }]);
    expect(twice).toEqual([{ productId: 'p1', name: 'Charger', unitPrice: 2000, qty: 4 }]);
  });

  it('never adds less than one whole unit', () => {
    expect(addCartLine([], charger, 0)[0]?.qty).toBe(1);
    expect(addCartLine([], charger, 2.7)[0]?.qty).toBe(2);
  });

  it('drops a line when its qty reaches zero and removes lines by product', () => {
    const cart = addCartLine(addCartLine([], charger, 1), battery, 2);

    expect(changeCartLineQty(cart, 'p1', -1).map((l) => l.productId)).toEqual(['p2']);
    expect(changeCartLineQty(cart, 'p2', -1).find((l) => l.productId === 'p2')?.qty).toBe(1);
    expect(removeCartLine(cart, 'p2').map((l) => l.productId)).toEqual(['p1']);
  });

  it('rejects quantity additions exceeding MAX_POS_LINE_QTY without silently truncating units', () => {
    const nearCap = addCartLine([], charger, MAX_POS_LINE_QTY - 1);
    const addOverflow = tryAddCartLine(nearCap, charger, 5);
    const deltaOverflow = tryChangeCartLineQty(nearCap, 'p1', 2);
    const setOverflow = trySetCartLineQty(nearCap, 'p1', MAX_POS_LINE_QTY + 1);

    expect(addOverflow.overflow).toBe(true);
    expect(addOverflow.cart[0]?.qty).toBe(MAX_POS_LINE_QTY - 1);
    expect(addCartLine(nearCap, charger, 5)[0]?.qty).toBe(MAX_POS_LINE_QTY - 1);
    expect(deltaOverflow.overflow).toBe(true);
    expect(deltaOverflow.cart[0]?.qty).toBe(MAX_POS_LINE_QTY - 1);
    expect(setOverflow.overflow).toBe(true);
    expect(setOverflow.cart[0]?.qty).toBe(MAX_POS_LINE_QTY - 1);
  });

  it('preserves latest submitted scan sequence when responses resolve out of order', () => {
    const afterB = resolveLastAddedTarget({ id: null, seq: 0 }, { id: 'p2', seq: 2 });
    const afterLateA = resolveLastAddedTarget(afterB, { id: 'p1', seq: 1 });

    expect(afterB).toEqual({ id: 'p2', seq: 2 });
    expect(afterLateA).toEqual({ id: 'p2', seq: 2 });
  });
});
