import { expect, it } from 'vitest';
import { receiptDetailSchema, receiptFacts } from './receipt-detail';
import { receiptBadge } from './sales-register';

const detail = {
  receipt: {
    id: 'r1', voucherNo: 'SR-0007', docType: 'SR', receiptDate: '2026-12-16', paymentMode: 'cash',
    bankName: '—', cashAmount: 350, whtAmount: 0, totalSettled: 350, unallocated: 0, reference: ' ', notes: 'Paid at counter',
  },
  customer: { id: 'c1', name: 'Noori Lab', phone: '' },
  allocations: [{ invoiceNumber: 'SI-0003', unitName: 'General', allocated: 350 }],
};

it('reads receipts from servers with and without status and invoice links', () => {
  const older = receiptDetailSchema.parse(detail);
  const newer = receiptDetailSchema.parse({
    ...detail,
    receipt: { ...detail.receipt, status: 'voided' },
    allocations: [{ ...detail.allocations[0], invoiceId: 'i1' }],
  });

  expect(older.allocations[0]?.invoiceId).toBeUndefined();
  expect(newer.allocations[0]?.invoiceId).toBe('i1');
  expect(receiptBadge(older.receipt)).toEqual({ label: 'Cash', tone: 'ok' });
  expect(receiptBadge(newer.receipt)).toEqual({ label: 'Voided', tone: 'danger' });
});

it('lists only the receipt facts that have a value', () => {
  const receipt = receiptDetailSchema.parse(detail).receipt;

  expect(receiptFacts(receipt)).toEqual([
    { label: 'Payment method', value: 'Cash' },
    { label: 'Notes', value: 'Paid at counter' },
  ]);
  expect(receiptFacts({ ...receipt, bankName: 'Meezan Bank' })).toContainEqual({ label: 'Bank', value: 'Meezan Bank' });
});
