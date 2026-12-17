import type { StatementLineItemDto, SupplierPaymentStatementDetailDto } from '@tezaccount/shared';
import { z } from 'zod';

export type StatementPeriod = 'This month' | 'Last month' | 'All time';

export const STATEMENT_PERIODS: StatementPeriod[] = ['This month', 'Last month', 'All time'];

function isoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');

  return `${year}-${m}-${d}`;
}

export function statementDateRange(period: StatementPeriod, now = new Date()): { fromDate?: string; toDate?: string } {
  if (period === 'All time') {
    return {};
  }

  const offset = period === 'Last month' ? -1 : 0;
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);

  return {
    fromDate: isoDate(first.getFullYear(), first.getMonth(), 1),
    toDate: isoDate(last.getFullYear(), last.getMonth(), last.getDate()),
  };
}

export function statementQueryParams(range: { fromDate?: string; toDate?: string }, detailed: boolean): string {
  const params = new URLSearchParams();

  if (range.fromDate) {
    params.set('fromDate', range.fromDate);
  }

  if (range.toDate) {
    params.set('toDate', range.toDate);
  }

  if (detailed) {
    params.set('detailed', '1');
  }

  const query = params.toString();

  return query ? `?${query}` : '';
}

export const journalLineSchema = z.object({
  code: z.string(),
  account: z.string(),
  description: z.string().default(''),
  debit: z.number(),
  credit: z.number(),
});

export const divisionSliceSchema = z.object({
  unitName: z.string(),
  original: z.number(),
  paid: z.number(),
  credited: z.number().optional(),
  remaining: z.number(),
});

const invoiceStatementItemSchema = z.object({
  kind: z.literal('invoice'),
  productCode: z.string(),
  productName: z.string(),
  serialNumber: z.string().nullish(),
  qty: z.number(),
  unitPrice: z.number(),
  unitPriceMinor: z.string(),
  discountMinor: z.string(),
  taxMinor: z.string(),
  lineTotal: z.number(),
  lineTotalMinor: z.string(),
});

const creditStatementItemSchema = z.object({
  kind: z.literal('credit'),
  productCode: z.string(),
  productName: z.string(),
  serialNumber: z.string().nullish(),
  qty: z.number(),
  unitPrice: z.number(),
  unitPriceMinor: z.string(),
  taxMinor: z.string(),
  lineTotal: z.number(),
  lineTotalMinor: z.string(),
});

const claimStatementItemSchema = z.object({
  kind: z.literal('claim'),
  productCode: z.string(),
  productName: z.string(),
  serialNumber: z.string().nullish(),
  qty: z.number(),
  resolution: z.literal('invoice_credit'),
  sourceInvoiceId: z.string(),
  sourceInvoiceNumber: z.string(),
  sourceLineNo: z.number(),
  lineTotal: z.number(),
  lineTotalMinor: z.string(),
});

const billStatementItemSchema = z.object({
  kind: z.literal('bill_line'),
  productCode: z.string(),
  productName: z.string(),
  serialNumber: z.string().nullish(),
  qty: z.number().nullable(),
  lineTotal: z.number(),
  lineTotalMinor: z.string(),
});

export const statementItemSchema: z.ZodType<StatementLineItemDto> = z.discriminatedUnion('kind', [
  invoiceStatementItemSchema,
  creditStatementItemSchema,
  claimStatementItemSchema,
  billStatementItemSchema,
]);

export const supplierPaymentDetailSchema: z.ZodType<SupplierPaymentStatementDetailDto> = z.object({
  paymentMode: z.string(),
  bankCode: z.string(),
  bankName: z.string(),
  allocationMode: z.string(),
  currencyCode: z.string(),
  exchangeRate: z.number(),
  cashAmount: z.number(),
  cashAmountTxn: z.number(),
  whtAmount: z.number(),
  whtAmountMinor: z.string(),
  totalSettled: z.number(),
  unallocated: z.number(),
  unallocatedMinor: z.string(),
  realizedFxGainLoss: z.number(),
  allocations: z.array(z.object({
    billNumber: z.string(),
    unitName: z.string(),
    allocated: z.number(),
    allocatedMinor: z.string(),
  })),
});

export const statementRowSchema = z.object({
  journalId: z.string().optional(),
  date: z.string(),
  docType: z.string(),
  details: z.string(),
  voucherNo: z.string(),
  reference: z.string().default(''),
  notes: z.string().optional(),
  debit: z.number(),
  credit: z.number(),
  balance: z.number(),
  items: z.array(statementItemSchema).optional(),
  paymentDetail: supplierPaymentDetailSchema.optional(),
});

export type StatementRow = z.infer<typeof statementRowSchema>;
