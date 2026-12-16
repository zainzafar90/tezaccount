import { z } from 'zod';
import { type BadgeTone, documentStatusLabel, documentStatusTone, paymentModeLabel } from '../../design/document-labels';
import { formatRupees, readMinor } from '../../design/money';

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
  docType: z.literal('SI'),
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
  reference: z.string(),
});
const receiptRow = z.object({
  id: z.string(),
  docType: z.enum(['SR', 'RSR']),
  voucherNo: z.string(),
  receiptDate: z.string(),
  customerName: z.string(),
  status: z.string(),
  paymentMode: z.string(),
  cashAmount: z.number(),
  cashAmountMinor: minor,
});

export const invoiceDetailSchema = z.object({
  invoice: invoice.extend({
    dueDate: z.string().nullable(),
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
  customer: z.object({ id: z.string(), name: z.string(), phone: z.string() }),
  lines: z.array(z.object({
    id: z.string(),
    productName: z.string(),
    qty: z.number(),
    unitPrice: z.number(),
    unitPriceMinor: minor,
    lineTotal: z.number(),
    lineTotalMinor: minor,
  })),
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
    params.set('docType', 'SI');
    params.set('statusFilter', status?.toLowerCase() ?? 'all');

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

export function invoiceStatus(row: z.infer<typeof invoice>) {
  const due = readMinor(row.balanceDue, row.balanceDueMinor);
  const open = due > 0n && (row.status === 'approved' || row.status === 'partially_paid');
  const total = readMinor(row.total, row.totalMinor);

  if (open) {
    return { due, open, total, label: `${formatRupees(due)} due`, tone: 'warn' as BadgeTone };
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
