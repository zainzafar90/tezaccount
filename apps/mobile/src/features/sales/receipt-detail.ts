import { formatAllocationModeLabel } from '@tezaccount/shared';
import { z } from 'zod';
import { paymentModeLabel } from '../../design/document-labels';
import { journalLineSchema } from '../../design/statement-period';

export const receiptDetailSchema = z.object({
  org: z.object({ currency: z.string().optional() }).optional(),
  receipt: z.object({
    id: z.string(),
    voucherNo: z.string(),
    docType: z.enum(['SR', 'RSR']),
    receiptDate: z.string(),
    status: z.string().optional(),
    paymentMode: z.string(),
    allocationMode: z.string().optional(),
    bankCode: z.string().optional(),
    bankName: z.string(),
    cashAmount: z.number(),
    whtAmount: z.number(),
    totalSettled: z.number().optional(),
    unallocated: z.number(),
    reference: z.string(),
    notes: z.string(),
  }),
  customer: z.object({ id: z.string(), name: z.string(), phone: z.string(), accountNumber: z.string().optional() }),
  allocations: z.array(z.object({
    invoiceId: z.string().optional(),
    invoiceNumber: z.string(),
    unitName: z.string().optional(),
    allocated: z.number(),
  })),
  journalLines: z.array(journalLineSchema).optional(),
});

export type ReceiptDetail = z.infer<typeof receiptDetailSchema>;

export interface ReceiptFact {
  label: string;
  value: string;
}

export function receiptFacts(receipt: ReceiptDetail['receipt']): ReceiptFact[] {
  const facts: ReceiptFact[] = [{ label: 'Method', value: paymentModeLabel(receipt.paymentMode) }];
  const bankLabel = receipt.bankName === '—'
    ? ''
    : [receipt.bankCode?.trim(), receipt.bankName.trim()].filter(Boolean).join(' · ');

  if (bankLabel) {
    facts.push({ label: 'Account', value: bankLabel });
  }

  if (receipt.allocationMode?.trim()) {
    facts.push({ label: 'Allocation', value: formatAllocationModeLabel(receipt.allocationMode) });
  }

  return facts;
}
