import { describe, expect, it } from 'vitest';
import { customerBalances } from '../khata/khata-balances';
import {
  customerDetailSchema, customerDirectorySchema, customerInput, customerKhataSchema,
  customerPath, customerStatementSchema, nextCustomerPage,
} from './customer-register';

const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
const other = 'd4bd5e1c-4d0e-4e42-9d52-3127ecd4c126';
const summary = { youWillGet: -20.05 };
const party = { id, businessName: 'Ali Solar', phone: '', openReceivable: -20.05 };
const directory = {
  totalCustomers: 4, totalOpenBalance: -20, totalOpenBalanceMinor: '-2005',
  customers: [
    { id, name: 'Ali Solar', phone: '', openBalance: -20, openBalanceMinor: '-2005' },
    { id: other, name: 'Bilal', phone: '0330', openBalance: 0 },
  ],
};

describe('Customer directory and Khata', () => {
  it('preserves directory order, credit, exact paisas and settled accounts', () => {
    const page = customerDirectorySchema.parse(directory);
    const view = customerBalances(page, true);

    expect(view).toMatchObject({ amount: 'PKR 20.05', credit: true });
    expect(view.customers).toMatchObject([{ id, credit: true, amount: 2005n }, { id: other, amount: 0n }]);
    expect(view.mixed).toBe(false);
    expect(customerBalances(page).customers).toHaveLength(1);
    expect(customerDirectorySchema.safeParse({ ...directory, totalOpenBalanceMinor: 'wrong' }).success).toBe(false);
  });

  it('uses the full result count and stops on empty pages', () => {
    const page = customerDirectorySchema.parse(directory);

    expect(nextCustomerPage(page, 0)).toBe(2);
    expect(nextCustomerPage(page, 2)).toBeUndefined();
    expect(nextCustomerPage({ ...page, customers: [] }, 1)).toBeUndefined();
  });

  it('encodes searches, pagination and edit lookup without sending directory filters to Khata', () => {
    expect(customerPath('  Ali & Co ', 30, false)).toBe('/api/sales/customers?q=Ali+%26+Co&limit=30&offset=30');
    expect(customerPath('', 0, false, id)).toContain(`&customerId=${id}`);
    expect(customerPath('', 0, true)).toBe('/api/khata/overview?slim=1&q=&limit=30&offset=0');
  });

  it('parses Khata detail including openByUnit, slices, allocations and claims', () => {
    const customer = {
      ...party, accountNumber: 'C-01', liveKhataToken: '', totalBilled: 11, totalCollected: 31.05,
      openByUnit: [{ unitId: 'u1', unitName: 'Panels', remaining: 5 }],
      invoices: [{
        id, invoiceNumber: 'SI-1', invoiceDate: '2026-04-01', total: 11, balanceDue: 0,
        unitSlices: [{ businessUnitId: 'u1', businessUnitName: 'Panels', original: 11, remaining: 0 }],
      }],
      receipts: [{
        id: other, voucherNo: 'SR-2', paymentDate: '2026-04-02', paymentMode: 'cash',
        allocationMode: 'pro_rata', totalSettled: 31.05,
        allocations: [{ businessUnitName: 'Panels', allocated: 31.05 }],
      }],
      claims: [{
        id: 'cl1', claimNumber: 'CLM-1', claimDate: '2026-04-03', productName: 'Panel 550W',
        businessUnitName: 'Panels', resolution: 'invoice_credit', approvedAmount: 5, reason: 'Cracked',
        interUnitClearings: [{ fromUnitName: 'Panels', toUnitName: 'Batteries', amount: 5 }],
      }],
    };
    const page = customerKhataSchema.parse({ totalCustomers: 1, summary, customers: [customer] });
    const detail = customerDetailSchema.parse({ customer });

    expect(page.customers).toEqual([party]);
    expect(detail.customer.accountNumber).toBe('C-01');
    expect(detail.customer.openByUnit).toHaveLength(1);
    expect(detail.customer.claims?.[0]?.interUnitClearings).toHaveLength(1);
    expect(customerDetailSchema.safeParse({ customer: party }).success).toBe(false);
  });

  it('parses customer running statement with itemized lines', () => {
    const stmt = customerStatementSchema.parse({
      org: { currency: 'PKR' }, fromDate: '2026-12-01', toDate: '2026-12-31', detailed: true,
      customer: { id, accountNumber: 'C-01', name: 'Ali Solar', phone: '03001234567' },
      broughtForward: 100, totalDebit: 500, totalCredit: 200, closingBalance: 400,
      openByUnit: [{ unitId: 'u1', unitName: 'Panels', remaining: 400 }],
      rows: [{
        date: '2026-12-02', docType: 'SI', details: 'Sales Invoice', voucherNo: 'SI-01',
        debit: 500, credit: 0, balance: 600,
        items: [{
          kind: 'invoice', productCode: 'P-1', productName: 'Panel', qty: 2,
          unitPrice: 250, unitPriceMinor: '25000', discountMinor: '0', taxMinor: '0', lineTotal: 500, lineTotalMinor: '50000',
        }],
      }],
    });

    expect(stmt.rows[0]?.items).toHaveLength(1);
    expect(stmt.closingBalance).toBe(400);
  });
});

describe('Customer forms', () => {
  it('validates and trims input, applying defaults on create only', () => {
    expect(customerInput('  Ali Solar ', ' 0300 1234567 ', false).data).toMatchObject({
      businessName: 'Ali Solar', phone: '0300 1234567', termDays: 0, defaultDiscountPct: 0, isTaxFiler: true,
    });
    expect(customerInput('  Ali Solar ', ' ', true).data).toEqual({ businessName: 'Ali Solar', phone: '' });
    expect(customerInput('Ali', '', false).success).toBe(true);
  });

  it.each([true, false])('rejects invalid fields for edit mode %s', (editing) => {
    expect(customerInput(' a ', ' ', editing).success).toBe(false);
    expect(customerInput('Ali', '0'.repeat(41), editing).success).toBe(false);
  });
});
