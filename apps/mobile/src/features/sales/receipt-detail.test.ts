import { expect, it } from 'vitest';
import { receiptDetailSchema, receiptFacts } from './receipt-detail';
import { receiptBadge } from './sales-register';

const detail = {
  org: { currency: 'PKR' },
  receipt: {
    id: 'r1', voucherNo: 'SR-0007', docType: 'SR', receiptDate: '2026-12-16', paymentMode: 'cash',
    allocationMode: 'pro_rata', bankCode: '1101', bankName: '—',
    cashAmount: 350, whtAmount: 0, totalSettled: 350, unallocated: 0, reference: ' ', notes: 'Paid at counter',
  },
  customer: { id: 'c1', name: 'Noori Lab', phone: '', accountNumber: 'C-001' },
  allocations: [{ invoiceNumber: 'SI-0003', unitName: 'General', allocated: 350 }],
  journalLines: [{ code: '1101', account: 'Cash', description: 'Receipt', debit: 350, credit: 0 }],
};

it('reads receipts from servers with and without status and invoice links', () => {
  const older = receiptDetailSchema.parse(detail);
  const newer = receiptDetailSchema.parse({
    ...detail,
    receipt: { ...detail.receipt, status: 'voided' },
    allocations: [{ ...detail.allocations[0], invoiceId: 'i1' }],
  });

  expect(older.allocations[0]?.invoiceId).toBeUndefined();
  expect(older.allocations[0]?.unitName).toBe('General');
  expect(older.journalLines).toHaveLength(1);
  expect(newer.allocations[0]?.invoiceId).toBe('i1');
  expect(receiptBadge(older.receipt)).toEqual({ label: 'Cash', tone: 'ok' });
  expect(receiptBadge(newer.receipt)).toEqual({ label: 'Voided', tone: 'danger' });
});

it('lists payment method, bank account and allocation mode cleanly', () => {
  const receipt = receiptDetailSchema.parse(detail).receipt;

  expect(receiptFacts(receipt)).toEqual([
    { label: 'Method', value: 'Cash' },
    { label: 'Allocation', value: 'Proportional' },
  ]);
  expect(receiptFacts({ ...receipt, bankCode: '1102', bankName: 'Meezan Bank' }))
    .toContainEqual({ label: 'Account', value: '1102 · Meezan Bank' });
});
