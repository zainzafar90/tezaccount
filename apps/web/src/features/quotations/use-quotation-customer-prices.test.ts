import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { positiveMoneySchema } from '@tezaccount/shared';
import { ApiHttpError } from '../../app/http-client';
import { buildWorkspaceKey, scopedQueryKey } from '../../app/workspace-query-key';
import { i18n } from '../../i18n';
import type { SearchProductHit } from '../masters/masters-search.api';
import { computeSalesDraftTotals, createEmptySalesLine, MAX_SALES_LINE_QTY } from '../sales/sales-lines/sales-line-draft.reducer';
import { SalesLinesEditor } from '../sales/sales-lines/sales-lines-editor';
import {
  buildPipelinePriceGuard, hasPendingImmediateReceipt, runFrozenApproveQuote, runFrozenPipelineCreate, type FrozenQuoteApproval,
} from './quotation-create-guard';
import {
  didSavedQuotationTotalChange, repricedDocDestination, resolveQuotationPricingState, useQuotationCustomerPrices, validateQuotationDraft,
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
    expect(buildPipelinePriceGuard('SQ', false, sampleTotals, true)).toEqual({
      expectedTotalMinor: '10000',
      expectedLines: [{ productId: 'p1', businessUnitId: 'bu-1', qtyOrdered: '1.0000', unitPriceMinor: '10000', discountBps: 0, taxBps: 0, lineTotalMinor: '10000' }],
    });
    expect(buildPipelinePriceGuard('SO', true, sampleTotals)).toEqual({});
    expect(buildPipelinePriceGuard('SO', false, sampleTotals)).toEqual({
      expectedTotalMinor: '10000',
      expectedLines: [{ productId: 'p1', businessUnitId: 'bu-1', qtyOrdered: '1.0000', unitPriceMinor: '10000', discountBps: 0, taxBps: 0, lineTotalMinor: '10000' }],
    });
  });

  it('freezes Sales Order idempotent retries across price refreshes and invalid edits, respects refreshed customer discounts, protects receipts, and locks read-only historical lines', async () => {
    const custUuid = '00000000-0000-4000-8000-000000000010';
    const prodUuid = '00000000-0000-4000-8000-000000000011';
    const buUuid = '00000000-0000-4000-8000-000000000012';
    const refs = { pending: { current: null }, idem: { current: 'idem-1' } };
    const draft = {
      docType: 'SO' as const, requestApproval: false, customerId: custUuid, docDate: '2026-12-13',
      lines: [{ productId: prodUuid, qty: 1, unitPriceMajor: '100', itemDiscountPct: 0, taxPct: 0 }],
    };
    const guard100 = buildPipelinePriceGuard('SO', false, {
      estimatedTotalMinor: 10000n,
      pricedLines: [{ productId: prodUuid, businessUnitId: buUuid, qtyOrdered: '1.0000', unitPriceMinor: '10000', discountBps: 0, taxBps: 0, lineTotalMinor: '10000' }],
    });
    const guard120 = buildPipelinePriceGuard('SO', false, {
      estimatedTotalMinor: 12000n,
      pricedLines: [{ productId: prodUuid, businessUnitId: buUuid, qtyOrdered: '1.0000', unitPriceMinor: '12000', discountBps: 0, taxBps: 0, lineTotalMinor: '12000' }],
    });
    const sent: Array<{ idempotencyKey?: string; expectedTotalMinor?: string }> = [];

    await expect(runFrozenPipelineCreate(refs, draft, guard100, async (p) => {
      sent.push({ idempotencyKey: p.idempotencyKey, expectedTotalMinor: p.expectedTotalMinor });
      throw new Error('network lost');
    })).rejects.toThrow('network lost');
    /* Invalid edit or 403 keeps K1 */
    await expect(runFrozenPipelineCreate(refs, { ...draft, reference: 'x'.repeat(121) }, guard120, async () => ({ ok: true }))).rejects.toThrow();
    await expect(runFrozenPipelineCreate(refs, draft, guard120, async () => {
      throw new ApiHttpError('forbidden', 403);
    })).rejects.toThrow('forbidden');
    expect(refs.idem.current).toBe('idem-1');
    await runFrozenPipelineCreate(refs, draft, guard120, async (p) => {
      sent.push({ idempotencyKey: p.idempotencyKey, expectedTotalMinor: p.expectedTotalMinor });

      return { ok: true };
    });

    expect(sent).toEqual([
      { idempotencyKey: 'idem-1', expectedTotalMinor: '10000' },
      { idempotencyKey: 'idem-1', expectedTotalMinor: '10000' },
    ]);

    /* Approve retry resumes Q1 without recreating Q2 */
    const approveRef: { current: FrozenQuoteApproval | null } = { current: null };
    let creates = 0;
    const approveCalls: Array<{ quoteId: string; key?: string }> = [];
    const resolveTarget = async () => {
      creates += 1;

      return { quoteId: 'q-1', version: 1, payload: { expectedVersion: 1, invoiceDate: '2026-12-13', idempotencyKey: 'apr-1' } };
    };

    await expect(runFrozenApproveQuote(approveRef, resolveTarget, async (vars) => {
      approveCalls.push({ quoteId: vars.quoteId, key: vars.payload.idempotencyKey });
      throw new Error('approve response lost');
    })).rejects.toThrow('approve response lost');
    await runFrozenApproveQuote(approveRef, resolveTarget, async (vars) => {
      approveCalls.push({ quoteId: vars.quoteId, key: vars.payload.idempotencyKey });

      return { invoice: { id: 'inv-1' } };
    });

    expect(creates).toBe(1);
    expect(approveCalls).toEqual([
      { quoteId: 'q-1', key: 'apr-1' },
      { quoteId: 'q-1', key: 'apr-1' },
    ]);

    await expect(runFrozenPipelineCreate(refs, draft, guard100, async () => {
      throw new ApiHttpError('changed', 412);
    })).rejects.toThrow('changed');
    expect(refs.pending.current).toBeNull();

    const refreshed = new Map([['p1', { salePrice: 100, salePriceMinor: '10000', resolvedDefaultDiscountBps: 500, resolvedCustomerDiscountBps: 0 }]]);
    const explicit2Pct = { ...createEmptySalesLine('e1'), productId: 'p1', qty: '1', unitPrice: '100', discountPct: '2', taxRatePct: '0' };

    expect(computeSalesDraftTotals([explicit2Pct], refreshed, 10).estimatedTotalMinor).toBe(9800n);
    expect(hasPendingImmediateReceipt('SQ', false, true, { open: true, amount: '25.00' })).toBe(true);
    expect(hasPendingImmediateReceipt('SQ', false, true, { open: false, amount: '25.00' })).toBe(false);
    expect(positiveMoneySchema.safeParse('0.001').success).toBe(true);
    expect(positiveMoneySchema.safeParse('0.0000').success).toBe(false);

    const qc = new QueryClient();
    const roHtml = renderToStaticMarkup(
      createElement(QueryClientProvider, { client: qc },
        createElement(I18nextProvider, { i18n },
          createElement(SalesLinesEditor, {
            kind: 'quotation',
            readOnly: true,
            lines: [
              { ...createEmptySalesLine('line-a'), productId: 'p1', qty: '1', unitPrice: '10', discountPct: '0', taxRatePct: '0' },
              { ...createEmptySalesLine('line-b'), productId: 'p2', qty: '1', unitPrice: '90', discountPct: '0', taxRatePct: '0' },
            ],
            selectedProducts: new Map(),
            currencyPrefix: 'PKR',
            persistedDocument: { total: 100, totalQty: 2, lineTotalsByKey: new Map([['line-a', 10], ['line-b', 90]]) },
            onAddLine: vi.fn(), onSelectProduct: vi.fn(), onUpdateLine: vi.fn(), onRemoveLine: vi.fn(),
          })
        )
      )
    );

    expect(roHtml).not.toContain('Add Line');
    expect(roHtml).toContain('90.00');
  });

  it('ignores cached live customer pricing for historical quotations while editable quotes consume it', () => {
    const qc = new QueryClient();
    const product = { id: 'p1', salePrice: 100, salePriceMinor: '10000' } as SearchProductHit;
    const selectedProducts = new Map([['p1', product]]);
    const lines = [{ ...createEmptySalesLine('h1'), productId: 'p1', qty: '1', unitPrice: '100.00', discountPct: '0', taxRatePct: '0' }];

    qc.setQueryData(scopedQueryKey(['quotation-customer-prices', 'c1', ['p1']], buildWorkspaceKey('', null, false)), {
      priceListId: null, priceListName: null, prices: { p1: { unitPriceMinor: '10000', defaultDiscountBps: 1000 } },
    });

    let totals = { historical: 0, editable: 0 };

    function Probe() {
      const historical = useQuotationCustomerPrices('c1', lines, selectedProducts, false);
      const editable = useQuotationCustomerPrices('c1', lines, selectedProducts, true);

      totals = {
        historical: computeSalesDraftTotals(lines, historical.effectiveProducts, 0).estimatedTotal,
        editable: computeSalesDraftTotals(lines, editable.effectiveProducts, 0).estimatedTotal,
      };

      return createElement('span', null, totals.historical);
    }

    renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(Probe)));
    expect(totals).toEqual({ historical: 100, editable: 90 });
  });
});
