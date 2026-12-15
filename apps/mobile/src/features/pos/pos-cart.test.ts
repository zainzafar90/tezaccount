import { describe, expect, it } from 'vitest';
import type { CatalogProduct } from '../catalog/catalog.types';
import { cartItemCount, cartReducer, cartSummary, MAX_LINE_QTY, type CartLine } from './pos-cart';
import { activeTender, cashTenderOptions, parseCashInput, priceCart } from './pos-quote';

const bulb: CatalogProduct = {
  id: 'p4', code: 'LED18', sku: null, barcode: '8964000141', name: 'LED Bulb 18W',
  priceMinor: '45000', itemDiscountBps: 0, stockOnHand: 220, isService: false,
};
const panel: CatalogProduct = { ...bulb, id: 'p2', name: 'Solar Panel', priceMinor: '3180000', itemDiscountBps: 500 };

describe('cartReducer', () => {
  it('adds new lines and bumps existing ones', () => {
    let lines: CartLine[] = [];

    lines = cartReducer(lines, { type: 'add', product: bulb });
    lines = cartReducer(lines, { type: 'add', product: bulb });
    lines = cartReducer(lines, { type: 'add', product: panel });
    expect(lines.map((l) => [l.productId, l.qty])).toEqual([['p4', 2], ['p2', 1]]);
    expect(cartItemCount(lines)).toBe(3);
    expect(cartSummary(lines)).toBe('LED Bulb 18W ×2, Solar Panel ×1');
  });

  it('removes a line when stepped to zero and caps quantity', () => {
    const one = cartReducer([], { type: 'add', product: bulb });
    const capped = cartReducer([{ ...one[0] as CartLine, qty: MAX_LINE_QTY }], { type: 'step', productId: 'p4', delta: 1 });

    expect(cartReducer(one, { type: 'step', productId: 'p4', delta: -1 })).toEqual([]);
    expect(capped[0]?.qty).toBe(MAX_LINE_QTY);
    expect(cartReducer(one, { type: 'clear' })).toEqual([]);
  });
});

describe('priceCart', () => {
  it('prices exact minor units with item discounts through accounting-core', () => {
    const lines = cartReducer(cartReducer(cartReducer([], { type: 'add', product: bulb }), { type: 'add', product: bulb }), { type: 'add', product: panel });
    const priced = priceCart(lines);

    expect(priced.totalMinor).toBe(90_000n + 3_021_000n);
    expect(priced.quote.totalMinor).toBe('3111000');
    expect(priced.quote.lines[1]).toEqual({ productId: 'p2', unitPriceMinor: '3180000', discountMinor: '159000', lineTotalMinor: '3021000' });
  });
});

describe('cashTenderOptions', () => {
  it('offers exact cash then round notes above the total', () => {
    expect(cashTenderOptions(365_000n)).toEqual([365_000n, 370_000n, 400_000n, 500_000n]);
    expect(cashTenderOptions(45_000n)).toEqual([45_000n, 50_000n, 100_000n, 500_000n]);
  });

  it('does not repeat an exact round total', () => {
    expect(cashTenderOptions(500_000n)).toEqual([500_000n, 1_000_000n]);
  });
});

describe('parseCashInput', () => {
  it('reads whole and decimal rupees, ignoring thousands commas', () => {
    expect(parseCashInput('5,000')).toBe(500_000n);
    expect(parseCashInput(' 1250.5 ')).toBe(125_050n);
  });

  it('rejects anything that is not a plain amount', () => {
    expect(parseCashInput('')).toBeNull();
    expect(parseCashInput('-5')).toBeNull();
    expect(parseCashInput('1e5')).toBeNull();
    expect(parseCashInput('12.345')).toBeNull();
  });
});

describe('activeTender', () => {
  const options = [31_760_00n, 32_000_00n];

  it('highlights Exact until another amount is picked or typed', () => {
    expect(activeTender(options, null, '')).toBe(31_760_00n);
    expect(activeTender(options, 32_000_00n, '')).toBe(32_000_00n);
    expect(activeTender(options, 32_000_00n, '40000')).toBeNull();
  });
});
