import { z } from 'zod';
import { type BadgeTone, documentStatusLabel, documentStatusTone, paymentModeLabel } from '../../design/document-labels';
import { formatMoney, readMinor } from '../../design/money';
import { divisionSliceSchema, journalLineSchema } from '../../design/statement-period';

export interface SalesFilters {
  kind: 'invoices' | 'receipts';
  customerId?: string;
  q?: string;
  status?: string;
  pos?: { dateFrom: string; dateTo: string };
}

const minor = z.string().regex(/^-?\d+$/).nullish();
const invoice = z.object({
  id: z.string(),
  docType: z.enum(['SI', 'SC']),
  invoiceNumber: z.string(),
  invoiceDate: z.string(),
  status: z.string(),
  total: z.number(),
  totalMinor: minor,
  balanceDue: z.number(),
  balanceDueMinor: minor,
});
const invoiceRow = invoice.extend({
  customerName: z.string(),
  customerAccountNo: z.string().optional(),
  dueDate: z.string().nullish(),
  reference: z.string().default(''),
  notes: z.string().optional(),
  divisions: z.array(z.string()).optional(),
  daysPastDue: z.number().nullish(),
});
const receiptRow = z.object({
  id: z.string(),
  docType: z.enum(['SR', 'RSR']),
  voucherNo: z.string(),
  receiptDate: z.string(),
  customerName: z.string(),
  status: z.string(),
  paymentMode: z.string(),
  bankName: z.string().optional(),
  cashAmount: z.number(),
  cashAmountMinor: minor,
  whtAmount: z.number().optional(),
  totalSettled: z.number().optional(),
  unallocated: z.number().optional(),
  reference: z.string().optional(),
  notes: z.string().optional(),
  allocatedInvoices: z.array(z.string()).optional(),
  divisions: z.array(z.string()).optional(),
});

export const invoiceDetailSchema = z.object({
  org: z.object({ currency: z.string().optional() }).optional(),
  hideCostAndMargin: z.boolean().optional(),
  invoice: invoice.extend({
    dueDate: z.string().nullable(),
    reference: z.string().optional(),
    notes: z.string().optional(),
    priceListName: z.string().nullish(),
    fbrInvoiceNumber: z.string().optional(),
    paid: z.number(),
    paidMinor: minor,
    credited: z.number(),
    creditedMinor: minor,
    discount: z.number(),
    discountMinor: minor,
    tax: z.number(),
    taxMinor: minor,
    subtotal: z.number(),
    subtotalMinor: minor,
  }),
  customer: z.object({ id: z.string(), name: z.string(), phone: z.string(), accountNumber: z.string().optional() }),
  lines: z.array(z.object({
    id: z.string(),
    productCode: z.string().optional(),
    productName: z.string(),
    unitName: z.string().optional(),
    lotCode: z.string().optional(),
    serialNumber: z.string().nullish(),
    qty: z.number(),
    unitPrice: z.number(),
    unitPriceMinor: minor,
    discount: z.number().optional(),
    tax: z.number().optional(),
    lineTotal: z.number(),
    lineTotalMinor: minor,
    claimExpiresAt: z.string().nullish(),
  })),
  slices: z.array(divisionSliceSchema).optional(),
  journalLines: z.array(journalLineSchema).optional(),
});

export type InvoiceRow = z.infer<typeof invoiceRow>;
export type ReceiptRow = z.infer<typeof receiptRow>;
export type SalesRow = InvoiceRow | ReceiptRow;
export type InvoiceDetail = z.infer<typeof invoiceDetailSchema>;
export interface SalesPage {
  count: number;
  amount: bigint;
  items: SalesRow[];
}

export const invoicesSchema = z.object({
  totalInvoices: z.number().int().nonnegative(),
  totalOpen: z.number(),
  totalOpenMinor: minor,
  invoices: z.array(invoiceRow),
}).transform((page): SalesPage => ({
  count: page.totalInvoices,
  amount: readMinor(page.totalOpen, page.totalOpenMinor),
  items: page.invoices,
}));

export const receiptsSchema = z.object({
  totalReceipts: z.number().int().nonnegative(),
  totalCollected: z.number(),
  totalCollectedMinor: minor,
  receipts: z.array(receiptRow),
}).transform((page): SalesPage => ({
  count: page.totalReceipts,
  amount: readMinor(page.totalCollected, page.totalCollectedMinor),
  items: page.receipts,
}));

export function salesPath({ kind, q, customerId, status, pos }: SalesFilters, offset: number) {
  const params = new URLSearchParams({ slim: '1', limit: '25', offset: String(offset) });

  if (q?.trim()) {
    params.set('q', q.trim().slice(0, 120));
  }

  if (customerId) {
    params.set('customerId', customerId);
  }

  if (kind === 'invoices') {
    const isCredits = status === 'Credits';

    params.set('docType', isCredits ? 'SC' : 'SI');
    params.set('statusFilter', isCredits ? 'all' : (status?.toLowerCase() ?? 'all'));

    if (pos) {
      params.set('docNo', 'POS');
      params.set('dateFrom', pos.dateFrom);
      params.set('dateTo', pos.dateTo);
    }
  }

  return `/api/sales/${kind}?${params.toString()}`;
}

export function nextSalesOffset(page: SalesPage, offset: number) {
  const next = offset + page.items.length;

  return page.items.length > 0 && next < page.count ? next : undefined;
}

export function invoiceStatus(row: z.infer<typeof invoice>, currency = 'PKR') {
  const due = readMinor(row.balanceDue, row.balanceDueMinor);
  const total = readMinor(row.total, row.totalMinor);

  if (row.docType === 'SC') {
    const label = row.status === 'voided' ? 'Voided' : 'Credit note';
    const tone: BadgeTone = row.status === 'voided' ? 'danger' : 'info';

    return { due, open: false, total, label, tone };
  }

  const open = due > 0n && (row.status === 'approved' || row.status === 'partially_paid');

  if (open) {
    return { due, open, total, label: `${formatMoney(due, currency)} due`, tone: 'warn' as BadgeTone };
  }

  if (row.status === 'voided' || due > 0n) {
    return { due, open, total, label: documentStatusLabel(row.status), tone: documentStatusTone(row.status) };
  }

  return { due, open, total, label: 'Paid', tone: 'ok' as BadgeTone };
}

export function receiptBadge(row: Pick<ReceiptRow, 'docType' | 'paymentMode'> & { status?: string }): { label: string; tone: BadgeTone } {
  if (row.status === 'voided') {
    return { label: 'Voided', tone: 'danger' };
  }

  return row.docType === 'RSR' ? { label: 'Refund', tone: 'warn' } : { label: paymentModeLabel(row.paymentMode), tone: 'ok' };
}
