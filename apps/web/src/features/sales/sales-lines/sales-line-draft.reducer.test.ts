import { describe, expect, it } from 'vitest';
import { computeDocumentLinePricing } from '@tezaccount/accounting-core';
import { minorToNumber } from '@tezaccount/shared';
import {
  computeSalesDraftTotals,
  createEmptySalesLine,
  isSalesLineQtyOutOfRange,
  isValidSalesLineQty,
  MAX_SALES_LINE_QTY,
  parseExactDecimalInput,
} from './sales-line-draft.reducer';
import { checkInvoicePost, postableLines } from '../invoice-post-payload';
import { isSalesRowImeEvent } from './sales-line-row';

describe('parseExactDecimalInput and computeSalesDraftTotals', () => {
  it('normalizes shorthand decimals identically for preview and save', () => {
    expect(parseExactDecimalInput('.5')).toBe('0.5');
    expect(parseExactDecimalInput('1.')).toBe('1');
    expect(parseExactDecimalInput('80.00')).toBe('80.00');
    expect(parseExactDecimalInput('abc')).toBeNull();
    expect(parseExactDecimalInput('')).toBeNull();
  });

  it('matches accounting-core rounding, discount precedence, blank-rate fallback, tax, and multi-line totals', () => {
    const products = new Map([
      ['p1', { salePrice: 10.05, salePriceMinor: '1005' }],
      ['p2', { salePrice: 100, salePriceMinor: '10000' }],
    ]);
    const roundingLine = { ...createEmptySalesLine('l1'), productId: 'p1', qty: '1', unitPrice: '10.05', discountPct: '10', taxRatePct: '0' };
    const precedenceLine = { ...createEmptySalesLine('l2'), productId: 'p2', qty: '2', unitPrice: '', discountPct: '20', taxRatePct: '18' };
    const shorthandLine = { ...createEmptySalesLine('l3'), productId: 'p2', qty: '1', unitPrice: '.5', discountPct: '0', taxRatePct: '0' };
    const expectedRounding = computeDocumentLinePricing({
      qty: 1, unitPriceMinor: 1005n, itemDiscountBps: 1000, customerDiscountBps: 0, taxBps: 0,
    });
    const expectedPrecedence = computeDocumentLinePricing({
      qty: 2, unitPriceMinor: 10000n, itemDiscountBps: 2000, customerDiscountBps: 1000, taxBps: 1800,
    });
    const res1 = computeSalesDraftTotals([roundingLine], products, 0);
    const res2 = computeSalesDraftTotals([precedenceLine, shorthandLine], products, 10);

    expect(res1.lineTotals[0]).toBe(minorToNumber(expectedRounding.lineTotalMinor));
    expect(res2.lineTotals[0]).toBe(minorToNumber(expectedPrecedence.lineTotalMinor));
    expect(res2.lineTotals[1]).toBe(0.45);
    expect(res2.totalQty).toBe(3);
    expect(res2.estimatedTotal).toBe(minorToNumber(expectedPrecedence.lineTotalMinor + 45n));
  });

  it('uses supplied salePriceMinor directly without crashing on large exact values', () => {
    const products = new Map([['big', { salePrice: 90000000000001, salePriceMinor: '9000000000000100' }]]);
    const line = { ...createEmptySalesLine('big'), productId: 'big', qty: '1', unitPrice: '', discountPct: '0', taxRatePct: '0' };
    const expected = computeDocumentLinePricing({
      qty: 1, unitPriceMinor: 9000000000000100n, itemDiscountBps: 0, customerDiscountBps: 0, taxBps: 0,
    });
    const res = computeSalesDraftTotals([line], products, 0);

    expect(res.totalQty).toBe(1);
    expect(res.lineTotals[0]).toBe(minorToNumber(expected.lineTotalMinor));
  });

  it('guards unsafe pasted quantities without crashing render and detects IME keyCode 229', () => {
    const products = new Map([['p1', { salePrice: 100, salePriceMinor: '10000' }]]);
    const hugeLine = { ...createEmptySalesLine('huge'), productId: 'p1', qty: '95000000000001', unitPrice: '100' };
    const res = computeSalesDraftTotals([hugeLine], products, 0);

    expect(isSalesLineQtyOutOfRange('95000000000001')).toBe(true);
    expect(isSalesLineQtyOutOfRange('600000000000.0003')).toBe(true);
    expect(isValidSalesLineQty('600000000000.0003')).toBe(false);
    expect(isValidSalesLineQty('12345.6789')).toBe(true);
    expect(isSalesLineQtyOutOfRange('1000000000')).toBe(false);
    expect(isSalesLineQtyOutOfRange(String(MAX_SALES_LINE_QTY))).toBe(false);
    expect(res.totalQty).toBe(0);
    expect(res.lineTotals[0]).toBe(0);

    const billionLine = { ...createEmptySalesLine('b1'), productId: 'p1', qty: '1000000000', unitPrice: '0.01' };
    const billionRes = computeSalesDraftTotals([billionLine], products, 0);

    expect(billionRes.totalQty).toBe(1_000_000_000);
    expect(billionRes.estimatedTotal).toBe(10_000_000);

    const overrideMap = new Map([
      ['p1', { salePrice: 100, salePriceMinor: '8000', resolvedDefaultDiscountBps: 0 }],
      ['p2', { salePrice: 100, salePriceMinor: '10000', resolvedDefaultDiscountBps: 500 }],
    ]);
    const overrideLine = { ...createEmptySalesLine('ov'), productId: 'p1', qty: '1', unitPrice: '', discountPct: '', taxRatePct: '0' };
    const overrideRes = computeSalesDraftTotals([overrideLine], overrideMap, 10);
    const itemDefaultLine = { ...createEmptySalesLine('id1'), productId: 'p2', qty: '1', unitPrice: '', discountPct: '', taxRatePct: '0' };
    const itemExplicitLine = { ...createEmptySalesLine('id2'), productId: 'p2', qty: '1', unitPrice: '', discountPct: '2', taxRatePct: '0' };
    const itemRes = computeSalesDraftTotals([itemDefaultLine, itemExplicitLine], overrideMap, 0);

    expect(overrideRes.estimatedTotalMinor).toBe(8000n);
    expect(overrideRes.pricedLines[0]?.discountBps).toBe(0);
    expect(itemRes.pricedLines[0]?.discountBps).toBe(500);
    expect(itemRes.pricedLines[1]?.discountBps).toBe(200);

    expect(isSalesRowImeEvent({ keyCode: 229, nativeEvent: { isComposing: false } })).toBe(true);
    expect(isSalesRowImeEvent({ keyCode: 13, nativeEvent: { isComposing: false, keyCode: 229 } })).toBe(true);
    expect(isSalesRowImeEvent({ keyCode: 13, nativeEvent: { isComposing: true } })).toBe(true);
    expect(isSalesRowImeEvent({ keyCode: 13, nativeEvent: { isComposing: false, keyCode: 13 } })).toBe(false);
  });

  it('normalizes trailing fractional zeros and rejects invalid populated lines instead of dropping them', () => {
    expect(parseExactDecimalInput('2.00000')).toBe('2');
    expect(parseExactDecimalInput('2.50000')).toBe('2.5');
    expect(parseExactDecimalInput('2.12345')).toBeNull();
    expect(isValidSalesLineQty('2.00000')).toBe(true);
    expect(isValidSalesLineQty('2.12345')).toBe(false);

    const validTwoLines = [
      { ...createEmptySalesLine('a'), productId: 'p1', qty: '1', unitPrice: '100.00' },
      { ...createEmptySalesLine('b'), productId: 'p2', qty: '2.00000', unitPrice: '100.00' },
    ];
    const invalidSecondLine = [
      { ...createEmptySalesLine('a'), productId: 'p1', qty: '1', unitPrice: '100.00' },
      { ...createEmptySalesLine('b'), productId: 'p2', qty: '2.12345', unitPrice: '100.00' },
    ];

    expect(postableLines(validTwoLines)).toHaveLength(2);
    expect(checkInvoicePost({
      customerId: 'c1', lines: validTwoLines, settlement: 'later', receipts: [], expectedTotalMinor: '30000',
    }).ok).toBe(true);
    expect(checkInvoicePost({
      customerId: 'c1', lines: invalidSecondLine, settlement: 'later', receipts: [], expectedTotalMinor: '10000',
    })).toEqual({ ok: false, errorKey: 'newInvoice.selectCustomerAndLine' });
  });
});
