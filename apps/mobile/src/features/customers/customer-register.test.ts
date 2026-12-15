import { describe, expect, it } from 'vitest';
import { customerBalances } from '../khata/khata-balances';
import {
  customerDetailSchema, customerDirectorySchema, customerInput, customerKhataSchema, customerPath, nextCustomerPage,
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

  it('parses only fields used by Khata and detail, including Receipts and Sales Invoices', () => {
    const customer = {
      ...party, liveKhataToken: '', totalBilled: 11, totalCollected: 31.05, claims: [],
      invoices: [{ id, invoiceNumber: 'SI-1', invoiceDate: '2026-04-01', total: 11, balanceDue: 0 }],
      receipts: [{ id: other, voucherNo: 'SR-2', paymentDate: '2026-04-02', paymentMode: 'cash', totalSettled: 31.05 }],
    };
    const page = customerKhataSchema.parse({ totalCustomers: 1, summary, customers: [customer] });
    const detail = customerDetailSchema.parse({ customer });

    expect(page.customers).toEqual([party]);
    expect(customerBalances(page).amount).toBe('PKR 20.05');
    expect(detail.customer.invoices[0]?.invoiceNumber).toBe('SI-1');
    expect(detail.customer.receipts[0]?.totalSettled).toBe(31.05);
    expect(detail.customer).not.toHaveProperty('claims');
    expect(customerDetailSchema.safeParse({ customer: party }).success).toBe(false);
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
