import { describe, expect, it } from 'vitest';
import { purchasePath } from './purchase-path';
import { billPage, billsSchema, nextPurchasePage, paymentPage, paymentsSchema, supplierInput, supplierPage, suppliersSchema } from './purchase-register';

const supplierId = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('supplier register', () => {
  const register = suppliersSchema.parse({
    totalSuppliers: 2, totalPayables: 50, totalPayablesMinor: '5025', showBalance: true,
    suppliers: [
      { id: supplierId, businessName: 'Shop', accountNumber: 'A', status: 'active', phone: null, mobile: '03', balanceDue: 100, balanceDueMinor: '10025' },
      { id: '7b07dd03-2e07-4532-b8a8-adabc82879a7', businessName: 'Ali', accountNumber: 'B', status: 'inactive', phone: null, mobile: null, balanceDue: -50 },
    ],
  });

  it('prefers minor units and distinguishes amounts owed from supplier credit', () => {
    expect(supplierPage(register, true)).toMatchObject({
      total: 2, payable: 5025n,
      rows: [
        { detail: 'A · 03', amount: 'PKR 100.25', caption: 'You owe' },
        { detail: 'B · Inactive', amount: 'PKR 50.00', caption: 'In credit' },
      ],
    });
  });

  it('keeps both totals and individual balances private without both permissions', () => {
    for (const page of [supplierPage(register, false), supplierPage({ ...register, showBalance: false }, true)]) {
      expect(page.payable).toBeUndefined();
      expect(page.rows[0]).toEqual({ id: supplierId, title: 'Shop', detail: 'A · 03' });
    }
  });

  it('stops paging on empty results and the last page', () => {
    const page = supplierPage({ ...register, totalSuppliers: 4 }, true);

    expect(nextPurchasePage(page, 0)).toBe(2);
    expect(nextPurchasePage(page, 2)).toBeUndefined();
    expect(nextPurchasePage({ ...page, rows: [] }, 0)).toBeUndefined();
  });

  it('trims supplier fields, applies shared defaults and rejects invalid submissions', () => {
    expect(supplierInput('  Ali Solar ', '  03 ')).toMatchObject({ success: true, data: { businessName: 'Ali Solar', phone: '03', termDays: 0 } });
    expect(supplierInput('Store', '  ')).toMatchObject({ success: true, data: { phone: undefined } });
    expect(supplierInput('  ', '').success).toBe(false);
    expect(supplierInput('Store', '0'.repeat(41)).success).toBe(false);
  });
});

describe('purchase registers', () => {
  const base = { id: 'a6941e26-8bb0-42c9-a815-5c2c908692c9', supplierName: 'Shop', status: 'posted' };
  const bill = { ...base, billNumber: 'VI-9', billDate: '2026-06-01', total: 1200, totalMinor: '120010', balanceDue: 700.25 };
  const payment = { ...base, voucherNo: 'VP-9', paymentDate: '2026-06-01', paymentMode: 'bank_transfer', totalSettled: 499.85 };
  const bills = billsSchema.parse({ bills: [bill], totalBills: 1, hideCostAndMargin: false });
  const payments = paymentsSchema.parse({ payments: [payment], totalPayments: 1, hideCostAndMargin: false });

  it('displays due balances, FX metadata, credit notes and avoids marking voided bills as open', () => {
    expect(billPage(bills).rows[0]).toMatchObject({
      amount: 'PKR 1,200.10', detail: expect.stringMatching(/^VI-9 · 1 Jun/), badge: { label: 'PKR 700.25 due', tone: 'warn' },
    });
    const fxBills = billsSchema.parse({
      bills: [{ ...bill, currencyCode: 'USD', totalTxn: 100, balanceDueTxn: 50, shipmentRef: 'CONT-7' }],
      totalBills: 1, hideCostAndMargin: false,
    });

    expect(billPage(fxBills).rows[0]).toMatchObject({
      amount: 'USD 100.00', badge: { label: 'USD 50.00 due', tone: 'warn' },
    });
    expect(billPage({ ...bills, bills: [{ ...bill, status: 'voided' }] }).rows[0]).toMatchObject({ badge: { label: 'Voided', tone: 'danger' }, tone: 'muted' });
  });

  it('shows settled amounts for payments and labels voided entries', () => {
    expect(paymentPage(payments).rows[0]).toMatchObject({
      amount: 'PKR 499.85', badge: { label: 'Bank transfer', tone: 'ok' },
    });
    expect(paymentPage({ ...payments, payments: [{ ...payment, status: 'voided' }] }).rows[0]).toMatchObject({ badge: { label: 'Voided', tone: 'danger' }, tone: 'muted' });
  });

  it('blocks redacted registers if the server denies cost access', () => {
    expect(() => billPage({ ...bills, hideCostAndMargin: true })).toThrow(expect.objectContaining({ status: 403 }));
    expect(() => paymentPage({ ...payments, hideCostAndMargin: true })).toThrow(expect.objectContaining({ status: 403 }));
  });
});

describe('purchase URLs', () => {
  it('encodes supplier searches with paging', () => {
    expect(purchasePath({ tab: 'suppliers', search: '  A & B ' }, 30)).toBe('/api/purchases/suppliers?q=A+%26+B&offset=30&limit=30');
  });

  it('scopes a register to a supplier and filters bills, credits and payments separately', () => {
    const filters = { search: '', supplierId };
    const bills = purchasePath({ ...filters, tab: 'bills', status: 'Open' }, 0);
    const credits = purchasePath({ ...filters, tab: 'bills', status: 'Credits' }, 0);
    const payments = purchasePath({ ...filters, tab: 'payments', status: 'Posted' }, 30);

    expect(bills).toContain(`tab=bills&slim=1&registerOnly=1&supplierId=${supplierId}&billType=VI&statusFilter=open`);
    expect(credits).toContain(`supplierId=${supplierId}&billType=VC`);
    expect(payments).toContain(`tab=payments&slim=1&registerOnly=1&supplierId=${supplierId}&purchaseStatus=posted`);
    expect(() => purchasePath({ tab: 'payments', search: '', supplierId: 'bad' }, 0)).toThrow();
  });
});
