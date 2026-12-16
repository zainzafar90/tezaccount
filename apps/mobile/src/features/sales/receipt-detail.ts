import { z } from 'zod';
import { paymentModeLabel } from '../../design/document-labels';

export const receiptDetailSchema = z.object({
  receipt: z.object({
    id: z.string(),
    voucherNo: z.string(),
    docType: z.enum(['SR', 'RSR']),
    receiptDate: z.string(),
    status: z.string().optional(),
    paymentMode: z.string(),
    bankName: z.string(),
    cashAmount: z.number(),
    whtAmount: z.number(),
    unallocated: z.number(),
    reference: z.string(),
    notes: z.string(),
  }),
  customer: z.object({ id: z.string(), name: z.string(), phone: z.string() }),
  allocations: z.array(z.object({
    invoiceId: z.string().optional(),
    invoiceNumber: z.string(),
    allocated: z.number(),
  })),
});

export type ReceiptDetail = z.infer<typeof receiptDetailSchema>;

export interface ReceiptFact {
  label: string;
  value: string;
}

export function receiptFacts(receipt: ReceiptDetail['receipt']): ReceiptFact[] {
  const facts: ReceiptFact[] = [{ label: 'Payment method', value: paymentModeLabel(receipt.paymentMode) }];
  const optional: Array<[string, string]> = [
    ['Bank', receipt.bankName === '—' ? '' : receipt.bankName],
    ['Reference', receipt.reference],
    ['Notes', receipt.notes],
  ];

  for (const [label, value] of optional) {
    if (value.trim()) {
      facts.push({ label, value: value.trim() });
    }
  }

  return facts;
}
