import { describe, expect, it } from 'vitest';
import { emptyPoLine, isPoLineComplete, isPoLineTouched } from './purchase-order-line-draft';

describe('purchase order line draft', () => {
  const blank = emptyPoLine('po-1');

  it('starts blank with qty 1', () => {
    expect(blank).toEqual({ key: 'po-1', productId: '', qty: '1', unitCostMajor: '' });
    expect(isPoLineTouched(blank)).toBe(false);
    expect(isPoLineComplete(blank)).toBe(false);
  });

  it('counts a line as touched once it has a product or a cost', () => {
    expect(isPoLineTouched({ ...blank, productId: 'p1' })).toBe(true);
    expect(isPoLineTouched({ ...blank, unitCostMajor: ' 12 ' })).toBe(true);
  });

  it('needs a product, positive qty and positive cost to be complete', () => {
    const line = { ...blank, productId: 'p1', unitCostMajor: '120.50' };

    expect(isPoLineComplete(line)).toBe(true);
    expect(isPoLineComplete({ ...line, qty: '0' })).toBe(false);
    expect(isPoLineComplete({ ...line, unitCostMajor: '' })).toBe(false);
    expect(isPoLineComplete({ ...line, productId: '' })).toBe(false);
  });
});
