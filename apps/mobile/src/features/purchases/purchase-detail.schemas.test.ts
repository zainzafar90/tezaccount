import { describe, expect, it } from 'vitest';
import { billDetails, billLineFacts, supplierPaymentFacts } from './purchase-detail-facts';
import {
  supplierBillDetailSchema, supplierPaymentDetailSchema, supplierStatementSchema,
} from './purchase-detail.schemas';

describe('purchase detail and statement schemas', () => {
  it('parses supplier bill detail with FX, product lines, expense lines and journal', () => {
    const parsed = supplierBillDetailSchema.parse({
      org: { currency: 'PKR' },
      bill: {
        id: 'b1', docType: 'VI', billNumber: 'VI-2026-0001', billDate: '2026-12-01', dueDate: '2026-12-31',
        status: 'partially_paid', currencyCode: 'USD', exchangeRate: 278.5, shipmentRef: 'SHIP-1',
        reference: 'PO-1', notes: 'Port cleared', totalTxn: 100, balanceDueTxn: 40,
        subtotal: 27850, tax: 0, total: 27850, paid: 16710, credited: 0, balanceDue: 11140,
      },
      supplier: { id: 's1', name: 'Longi Impex', accountNumber: 'SUP-01', phone: '03001234567' },
      lines: [{ productCode: 'PNL-1', productName: 'Panel 550W', lotCode: 'L-1', qty: 10, unitCost: 2500, lineTotal: 25000 }],
      expenseLines: [{ accountCode: '6100', accountName: 'Freight', description: 'Sea freight', amount: 2850, tax: 0 }],
      slices: [{ unitName: 'Panels', original: 27850, paid: 16710, remaining: 11140 }],
      journalLines: [{ code: '2100', account: 'Accounts Payable', description: 'Bill', debit: 0, credit: 27850 }],
    });

    expect(parsed.lines).toHaveLength(1);
    expect(parsed.expenseLines).toHaveLength(1);
    expect(parsed.journalLines).toHaveLength(1);
    const [firstLine] = parsed.lines;

    expect(firstLine).toBeDefined();
    expect(firstLine ? billLineFacts(firstLine) : []).toEqual([
      { label: 'Code', value: 'PNL-1' },
      { label: 'Lot', value: 'L-1' },
    ]);
    expect(billDetails(parsed.bill, 'PKR')).toEqual([
      { label: 'Reference', value: 'PO-1' },
      { label: 'Shipment', value: 'SHIP-1' },
      { label: 'Exchange rate', value: '1 USD = 278.5 PKR' },
    ]);
  });

  it('parses supplier payment detail with or without status, allocationMode and billId', () => {
    const base = {
      org: { currency: 'PKR' },
      payment: {
        id: 'p1', voucherNo: 'VP-2026-0001', docType: 'VPW', paymentDate: '2026-12-05',
        currencyCode: 'PKR', exchangeRate: 1, cashAmountTxn: 950, realizedFxGainLoss: 0,
        bankCode: '1102', bankName: 'Main Bank', paymentMode: 'bank_transfer',
        reference: 'IBFT-77', notes: 'Settled bill', cashAmount: 950, whtAmount: 50, totalSettled: 1000, unallocated: 0,
      },
      supplier: { id: 's1', name: 'Longi Impex', accountNumber: 'SUP-01', phone: '' },
      allocations: [{ billNumber: 'VI-2026-0001', unitName: 'Panels', allocated: 1000 }],
      journalLines: [],
    };
    const older = supplierPaymentDetailSchema.parse(base);
    const newer = supplierPaymentDetailSchema.parse({
      ...base,
      payment: { ...base.payment, status: 'posted', allocationMode: 'pro_rata' },
      allocations: [{ ...base.allocations[0], billId: 'b1' }],
    });

    expect(older.allocations[0]?.billId).toBeUndefined();
    expect(newer.allocations[0]?.billId).toBe('b1');
    expect(supplierPaymentFacts(newer.payment)).toEqual([
      { label: 'Method', value: 'Bank transfer' },
      { label: 'Account', value: '1102 · Main Bank' },
      { label: 'Allocation', value: 'Proportional' },
    ]);
  });

  it('parses supplier statement with openByCurrency and rich paymentDetail rows', () => {
    const parsed = supplierStatementSchema.parse({
      org: { currency: 'PKR' }, fromDate: null, toDate: null, detailed: true,
      supplier: { id: 's1', accountNumber: 'SUP-01', name: 'Longi Impex', phone: '0300' },
      broughtForward: 0, totalDebit: 1000, totalCredit: 2500, closingBalance: 1500,
      openByUnit: [{ unitId: 'u1', unitName: 'Panels', remaining: 1500 }],
      openByCurrency: [{ currencyCode: 'USD', remainingTxn: 5, remainingBase: 1500 }],
      rows: [{
        date: '2026-12-05', docType: 'VPW', details: 'Supplier Payment', voucherNo: 'VPW-1',
        debit: 1000, credit: 0, balance: 1500,
        paymentDetail: {
          paymentMode: 'bank_transfer', bankCode: '1102', bankName: 'Main Bank', allocationMode: 'pro_rata',
          currencyCode: 'PKR', exchangeRate: 1, cashAmount: 950, cashAmountTxn: 950,
          whtAmount: 50, whtAmountMinor: '5000', totalSettled: 1000, unallocated: 0, unallocatedMinor: '0',
          realizedFxGainLoss: 0, allocations: [{ billNumber: 'VI-1', unitName: 'Panels', allocated: 1000, allocatedMinor: '100000' }],
        },
      }],
    });

    expect(parsed.rows[0]?.paymentDetail?.allocations).toHaveLength(1);
    expect(parsed.openByCurrency[0]?.currencyCode).toBe('USD');
  });
});
