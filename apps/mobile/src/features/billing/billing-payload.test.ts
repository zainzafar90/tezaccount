import { createCombinedInvoiceSchema, recordTranchePaymentSchema } from '@tezaccount/shared';
import { describe, expect, it } from 'vitest';
import { billingAmount, invoicePayload, invoicePreview, paymentPayload } from './billing-payload';
import { CASH_ON_HAND } from './nominal-codes';

const customerId = '0f8fad5b-d9cb-469f-a165-70867728950e';
const productId = 'e4bda144-84b2-4e18-a231-eb00c9d09333';
const invoiceId = '07e16680-7a25-41b6-9c73-15a20bfa4039';
const date = '2026-12-15';
const line = { productId, qty: 3, unitPriceMinor: '42001', itemDiscountBps: 1000, name: 'Panel' };
const draft = invoicePreview(customerId, date, [line]);

describe('billing amounts', () => {
  it('accepts exact rupees and paisas, including properly grouped amounts', () => {
    expect(billingAmount(' 1,260.03 ')).toBe(126003n);
    expect(billingAmount('0.1')).toBe(10n);
    expect(billingAmount('90000000000001.01')).toBe(9000000000000101n);
  });

  it.each(['', '1,2', '-10', '0.001', '1e3', '9.99.9', '92233720368547758.08'])('rejects %s', (text) => {
    expect(billingAmount(text)).toBeNull();
  });
});

describe('Sales Invoice', () => {
  it('lets the server resolve customer discounts, prices and Business Units', () => {
    expect(draft).toEqual({ customerId, invoiceDate: date, lines: [{ productId, qty: 3, taxRatePct: 0 }] });

    const invoice = invoicePayload(draft, 110000n, 0n);

    expect(createCombinedInvoiceSchema.safeParse(invoice).success).toBe(true);
    expect(invoice).toMatchObject({ ...draft, expectedTotalMinor: '110000', overrideCreditLimit: false });
    expect(invoice).not.toHaveProperty('inlineReceipt');
  });

  it('posts cash as an exact decimal and refuses excess cash', () => {
    expect(invoicePayload(draft, 120030n, 100019n).inlineReceipt).toEqual({ amountMajor: '1000.19', paymentMode: 'cash' });
    expect(() => invoicePayload(draft, 120030n, 120031n)).toThrow();
    expect(() => invoicePayload(draft, 120030n, -1n)).toThrow();
  });

  it('applies shared line and calendar validation', () => {
    expect(() => invoicePreview(customerId, date, [])).toThrow();
    expect(() => invoicePreview(customerId, date, [{ ...line, qty: 0 }])).toThrow();
    expect(() => invoicePreview(customerId, '2026-02-30', [line])).toThrow();
  });
});

describe('Receipt', () => {
  const payment = { customerId, amountMinor: 101002n, paymentDate: date, account: ' bank ', reference: '  ' };

  it('omits stale bank fields on cash, leaving invoice allocation to the server', () => {
    const result = paymentPayload({ ...payment, mode: 'Cash' });

    expect(result).toEqual({ customerId, amountMinor: '101002', paymentDate: date, paymentMode: 'cash', allocationMode: 'pro_rata' });
    expect(recordTranchePaymentSchema.safeParse(result).success).toBe(true);
  });

  it('targets a single invoice and trims bank and cheque references', () => {
    const bank = paymentPayload({ ...payment, invoiceId, mode: 'Bank', reference: '  REF-1  ' });

    expect(bank).toMatchObject({ customerId, invoiceId, paymentMode: 'bank_transfer', bankAccountCode: 'bank', reference: 'REF-1' });
    expect(paymentPayload({ ...payment, mode: 'Cheque' })).toMatchObject({ paymentMode: 'cheque', bankAccountCode: 'bank' });
  });

  it('rejects invalid settlement amounts, banks and references', () => {
    expect(() => paymentPayload({ ...payment, mode: 'Cash', amountMinor: 0n })).toThrow();
    expect(() => paymentPayload({ ...payment, mode: 'Bank', account: ' ' })).toThrow();
    expect(() => paymentPayload({ ...payment, mode: 'Cheque', account: CASH_ON_HAND })).toThrow();
    expect(() => paymentPayload({ ...payment, mode: 'Bank', reference: 'x'.repeat(121) })).toThrow();
  });
});
