import { describe, expect, it } from 'vitest';
import {
  customerChoicePath, customerChoicesSchema, nextChoiceOffset, previewResponseFor,
  postedInvoiceSchema, postedPaymentSchema, receiptBanksSchema,
} from './billing-responses';
import { CASH_ON_HAND } from './nominal-codes';

const customerId = '0f8fad5b-d9cb-469f-a165-70867728950e';
const productId = 'e4bda144-84b2-4e18-a231-eb00c9d09333';

describe('customer picker', () => {
  it('trims, encodes and paginates, preserving exact ID lookups', () => {
    expect(customerChoicePath(' Ali & Co ', 25)).toBe('/api/masters/search?type=customers&q=Ali+%26+Co&offset=25&limit=25');
    expect(customerChoicePath('', 0, customerId)).toContain('&ids=' + customerId);
    expect(() => customerChoicePath('', 0, '../')).toThrow();
  });

  it('discards unrelated data and stops at the last page', () => {
    const item = { id: customerId, businessName: 'Ali', accountNumber: 'C-1', phone: '', status: 'active' };
    const page = customerChoicesSchema.parse({ total: 2, items: [{ ...item, creditLimit: 70 }] });

    expect(page.items).toEqual([item]);
    expect(nextChoiceOffset(page, 0)).toBe(1);
    expect(nextChoiceOffset(page, 1)).toBeUndefined();
    expect(nextChoiceOffset({ items: [], total: 2 }, 0)).toBeUndefined();
  });
});

describe('authoritative Sales Invoice preview', () => {
  const preview = previewResponseFor({ customerId, lines: [{ productId, qty: 2, taxRatePct: 0 }] });
  const line = { productId, productName: 'Panel', unitPrice: 10.05, discountPct: 5.5, qty: 2, lineTotal: 18.99 };
  const response = { customerId, priceListName: null, totalMinor: '1899', lines: [line] };

  it('normalizes the approved price, discount and line total for the cart', () => {
    expect(preview.parse(response).lines).toEqual([{
      productId, name: 'Panel', qty: 2, itemDiscountBps: 550, unitPriceMinor: '1005', lineTotalMinor: '1899',
    }]);
    expect(preview.parse({ ...response, lines: [{ ...line, lineTotalMinor: '1900' }] }).lines[0]?.lineTotalMinor).toBe('1900');
  });

  it('rejects mismatched quotes and invalid totals', () => {
    expect(preview.safeParse({ ...response, lines: [{ ...line, qty: 3 }] }).success).toBe(false);
    expect(preview.safeParse({ ...response, customerId: productId }).success).toBe(false);
    expect(preview.safeParse({ ...response, totalMinor: '1899.0' }).success).toBe(false);
  });
});

it('presents only active receipt destinations without private financial details', () => {
  const accounts = [
    { name: 'Cash', code: CASH_ON_HAND, allowPaymentReceipt: true },
    { name: 'Bank A', code: 'bank', allowPaymentReceipt: true, balance: 133 },
    { name: 'Bank B', code: 'other', allowPaymentReceipt: false },
  ];

  expect(receiptBanksSchema.parse({ accounts })).toEqual([{ code: 'bank', name: 'Bank A', allowPaymentReceipt: true }]);
});

it('requires server document numbers before reporting success', () => {
  expect(postedInvoiceSchema.parse({ ok: true, invoiceNumber: 'SI-1' }).invoiceNumber).toBe('SI-1');
  expect(postedPaymentSchema.parse({ ok: true, voucherNo: 'SR-1' }).voucherNo).toBe('SR-1');
  expect(postedPaymentSchema.safeParse({ ok: true }).success).toBe(false);
});
