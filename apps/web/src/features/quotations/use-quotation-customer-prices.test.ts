import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { SearchProductHit } from '../masters/masters-search.api';
import { computeSalesDraftTotals, createEmptySalesLine, MAX_SALES_LINE_QTY } from '../sales/sales-lines/sales-line-draft.reducer';
import {
  buildPipelinePriceGuard,
  didSavedQuotationTotalChange,
  repricedDocDestination,
  resolveQuotationPricingState,
  useQuotationCustomerPrices,
  validateQuotationDraft,
} from './use-quotation-customer-prices';

describe('quotation customer pricing and save guards', () => {
  it('treats cached background refetches as loading so automatic-price saves wait for fresh rates', () => {
    expect(resolveQuotationPricingState(true, false, true, false)).toBe('loading');
    expect(resolveQuotationPricingState(true, true, false, false)).toBe('loading');
    expect(resolveQuotationPricingState(true, false, false, true)).toBe('unavailable');
    expect(resolveQuotationPricingState(true, false, false, false)).toBe('ready');
    expect(resolveQuotationPricingState(false, true, true, true)).toBe('ready');
  });

  it('detects when the server-saved total or any individual line pricing differs from the reviewed preview', () => {
    expect(didSavedQuotationTotalChange({ total: 80, totalMinor: '8000' }, 10000n)).toBe(true);
    expect(didSavedQuotationTotalChange({ total: 100, totalMinor: '10000' }, 10000n)).toBe(false);
    expect(didSavedQuotationTotalChange({ total: 80 }, 10000n)).toBe(true);

    const lineA = { productId: 'p1', businessUnitId: 'bu-1', qtyOrdered: '1.0000', unitPriceMinor: '10000', discountBps: 0, taxBps: 0, lineTotalMinor: '10000' };
    const lineB = { productId: 'p2', businessUnitId: 'bu-2', qtyOrdered: '1.0000', unitPriceMinor: '10000', discountBps: 0, taxBps: 0, lineTotalMinor: '10000' };
    const expectedLines = [lineA, lineB];
    const offsettingSaved = {
      total: 200,
      totalMinor: '20000',
      lines: [
        { ...lineA, unitPriceMinor: '12000', lineTotalMinor: '12000' },
        { ...lineB, unitPriceMinor: '8000', lineTotalMinor: '8000' },
      ],
    };

    expect(didSavedQuotationTotalChange(offsettingSaved, 20000n, expectedLines)).toBe(true);
    expect(didSavedQuotationTotalChange({ total: 200, totalMinor: '20000', lines: expectedLines }, 20000n, expectedLines)).toBe(false);
    expect(repricedDocDestination('SO', undefined, 'so-1')).toEqual({ section: 'sales-orders' });
    expect(repricedDocDestination('SQ', undefined, 'sq-1')).toEqual({ section: 'sales-quotation-workbench', params: { quoteId: 'sq-1' } });
  });

  it('blocks editable saves while customer pricing is refreshing and builds server price guards for direct Sales Orders', () => {
    const autoLine = { ...createEmptySalesLine('l1'), productId: 'p1', qty: '2', unitPrice: '' };
    const manualLine = { ...createEmptySalesLine('l2'), productId: 'p1', qty: '2', unitPrice: '90' };
    const hugeQtyLine = { ...createEmptySalesLine('l3'), productId: 'p1', qty: String(MAX_SALES_LINE_QTY + 1), unitPrice: '90' };

    expect(validateQuotationDraft('c1', [autoLine], true, 'loading')).toEqual({
      ok: false,
      errorKey: 'quotations.toast.pricesPending',
    });
    expect(validateQuotationDraft('c1', [manualLine], true, 'loading')).toEqual({
      ok: false,
      errorKey: 'quotations.toast.pricesPending',
    });
    expect(validateQuotationDraft('c1', [manualLine], false, 'loading').ok).toBe(true);
    expect(validateQuotationDraft('c1', [hugeQtyLine], true, 'ready')).toEqual({
      ok: false,
      errorKey: 'lines.qtyTooLarge',
    });

    const sampleTotals = {
      estimatedTotalMinor: 10000n,
      pricedLines: [{ productId: 'p1', businessUnitId: 'bu-1', qtyOrdered: '1.0000', unitPriceMinor: '10000', discountBps: 0, taxBps: 0, lineTotalMinor: '10000' }],
    };

    expect(buildPipelinePriceGuard('SQ', false, sampleTotals)).toEqual({});
    expect(buildPipelinePriceGuard('SO', true, sampleTotals)).toEqual({});
    expect(buildPipelinePriceGuard('SO', false, sampleTotals)).toEqual({
      expectedTotalMinor: '10000',
      expectedLines: [{ productId: 'p1', qtyOrdered: '1.0000', unitPriceMinor: '10000', discountBps: 0, taxBps: 0, lineTotalMinor: '10000' }],
    });
  });

  it('ignores cached live customer pricing for historical non-editable quotations', () => {
    const qc = new QueryClient();
    const product = { id: 'p1', salePrice: 100, salePriceMinor: '10000' } as SearchProductHit;
    const selectedProducts = new Map([['p1', product]]);
    const lines = [{ ...createEmptySalesLine('h1'), productId: 'p1', qty: '1', unitPrice: '100.00', discountPct: '0', taxRatePct: '0' }];

    qc.setQueryData(['quotation-customer-prices', 'c1', ['p1']], {
      priceListId: null,
      priceListName: null,
      prices: { p1: { unitPriceMinor: '10000', defaultDiscountBps: 1000 } },
    });

    let historicalTotal = 0;

    function Probe() {
      const { effectiveProducts } = useQuotationCustomerPrices('c1', lines, selectedProducts, false);

      historicalTotal = computeSalesDraftTotals(lines, effectiveProducts, 0).estimatedTotal;

      return createElement('span', null, historicalTotal);
    }

    renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(Probe)));

    expect(historicalTotal).toBe(100);
  });
});
