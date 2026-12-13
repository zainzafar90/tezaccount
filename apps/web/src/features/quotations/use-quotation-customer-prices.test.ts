import { describe, expect, it } from 'vitest';
import { createEmptySalesLine, MAX_SALES_LINE_QTY } from '../sales/sales-lines/sales-line-draft.reducer';
import {
  didSavedQuotationTotalChange,
  resolveQuotationPricingState,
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

  it('detects when the server-saved total differs from the reviewed preview total', () => {
    expect(didSavedQuotationTotalChange({ total: 80, totalMinor: '8000' }, 10000n)).toBe(true);
    expect(didSavedQuotationTotalChange({ total: 100, totalMinor: '10000' }, 10000n)).toBe(false);
    expect(didSavedQuotationTotalChange({ total: 80 }, 10000n)).toBe(true);
  });

  it('blocks saves while automatic prices are refreshing or when a line quantity exceeds the safe limit', () => {
    const autoLine = { ...createEmptySalesLine('l1'), productId: 'p1', qty: '2', unitPrice: '' };
    const manualLine = { ...createEmptySalesLine('l2'), productId: 'p1', qty: '2', unitPrice: '90' };
    const hugeQtyLine = { ...createEmptySalesLine('l3'), productId: 'p1', qty: String(MAX_SALES_LINE_QTY + 1), unitPrice: '90' };

    expect(validateQuotationDraft('c1', [autoLine], true, 'loading')).toEqual({
      ok: false,
      errorKey: 'quotations.toast.pricesPending',
    });
    expect(validateQuotationDraft('c1', [manualLine], true, 'loading').ok).toBe(true);
    expect(validateQuotationDraft('c1', [hugeQtyLine], true, 'ready')).toEqual({
      ok: false,
      errorKey: 'lines.qtyTooLarge',
    });
  });
});
