import { describe, expect, it, vi } from 'vitest';
import type { SearchProductHit } from '../masters/masters-search.api';
import { handleDiscountOrNotesKeyDown } from './pos-cart-discount';
import {
  addCartLine,
  changeCartLineQty,
  hasInvalidPosLineDrafts,
  MAX_POS_LINE_QTY,
  removeCartLine,
  resolveExactMinor,
  resolveLastAddedTarget,
  tryAddCartLine,
  tryChangeCartLineQty,
  trySetCartLineQty,
  validateRapidQtyInput,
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

  it('flags decimal and oversized rapid-entry quantities without silent conversion and blocks IME Enter in discount', () => {
    expect(validateRapidQtyInput('1.5')).toEqual({ parsed: null, tooLarge: false, invalid: true });
    expect(validateRapidQtyInput('100000')).toEqual({ parsed: 100000, tooLarge: true, invalid: true });
    expect(validateRapidQtyInput('5')).toEqual({ parsed: 5, tooLarge: false, invalid: false });
    expect(hasInvalidPosLineDrafts(addCartLine([], charger, 10000), { p1: { qtyText: '100000' } }, true)).toBe(true);
    expect(hasInvalidPosLineDrafts(addCartLine([], charger, 1), { p1: { qtyText: '1.5' } }, true)).toBe(true);
    expect(hasInvalidPosLineDrafts(addCartLine([], charger, 5), {}, true)).toBe(false);
    expect(resolveExactMinor('9000000000000100', 90000000000001)).toBe(9000000000000100n);
    expect(resolveExactMinor(undefined, 90000000000001)).toBe(9000000000000100n);

    const submit = vi.fn();

    handleDiscountOrNotesKeyDown({ key: 'Enter', keyCode: 229, preventDefault: vi.fn(), nativeEvent: { isComposing: true, keyCode: 229 } }, submit);
    handleDiscountOrNotesKeyDown({ key: 'Enter', keyCode: 229, preventDefault: vi.fn(), nativeEvent: { isComposing: false } }, submit);
    expect(submit).not.toHaveBeenCalled();

    handleDiscountOrNotesKeyDown({ key: 'Enter', keyCode: 13, preventDefault: vi.fn(), nativeEvent: { isComposing: false, keyCode: 13 } }, submit);
    expect(submit).toHaveBeenCalledTimes(1);
  });
});
