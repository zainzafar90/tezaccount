import { z } from 'zod';
import { pctToBps, type PreviewSalesInvoiceInput } from '@tezaccount/shared';
import { readMinor } from '../../design/money';
import { CASH_ON_HAND } from './nominal-codes';

export const customerChoicesSchema = z.object({
  total: z.number().int().nonnegative(),
  items: z.array(z.object({
    id: z.uuid(),
    businessName: z.string(),
    phone: z.string(),
    accountNumber: z.string(),
    status: z.string(),
    creditLimitMinor: z.string().regex(/^\d+$/).optional(),
    priceListId: z.string().uuid().nullish(),
    priceListName: z.string().nullish(),
  })),
});

export type CustomerChoice = z.infer<typeof customerChoicesSchema>['items'][number];

export function customerChoicePath(q: string, offset: number, id?: string) {
  const params = new URLSearchParams({ type: 'customers', q: q.trim(), offset: String(offset), limit: '25' });

  if (id) {
    params.set('ids', z.uuid().parse(id));
  }

  return '/api/masters/search?' + params.toString();
}

export function nextChoiceOffset(page: z.infer<typeof customerChoicesSchema>, offset: number) {
  const next = offset + page.items.length;

  return page.items.length > 0 && next < page.total ? next : undefined;
}

export const receiptBanksSchema = z.object({
  accounts: z.array(z.object({ code: z.string().min(1), name: z.string(), allowPaymentReceipt: z.boolean() })),
}).transform(({ accounts }) => accounts.filter((bank) => bank.allowPaymentReceipt && bank.code !== CASH_ON_HAND));

const major = z.number().nonnegative().max(90_000_000_000_000);
const minor = z.string().regex(/^\d+$/);

const invoicePreviewSchema = z.object({
  customerId: z.uuid(),
  totalMinor: minor,
  priceListName: z.string().nullable(),
  lines: z.array(z.object({
    productId: z.uuid(), productName: z.string(), qty: z.number(), lineTotal: major, lineTotalMinor: minor.nullish(),
    unitPrice: major, unitPriceMinor: minor.nullish(), discountPct: z.number(),
  }).transform((line) => ({
    productId: line.productId, name: line.productName, qty: line.qty,
    lineTotalMinor: readMinor(line.lineTotal, line.lineTotalMinor).toString(),
    unitPriceMinor: readMinor(line.unitPrice, line.unitPriceMinor).toString(),
    itemDiscountBps: pctToBps(line.discountPct),
  }))).min(1),
});

export function previewResponseFor(draft: PreviewSalesInvoiceInput) {
  return invoicePreviewSchema.refine((result) =>
    result.customerId === draft.customerId && result.lines.length === draft.lines.length &&
      result.lines.every((line, index) => {
        const input = draft.lines[index];

        return line.productId === input?.productId && line.qty === input.qty;
      })
  );
}

export const postedInvoiceSchema = z.object({ ok: z.literal(true), invoiceNumber: z.string() });
export const postedPaymentSchema = z.object({ ok: z.literal(true), voucherNo: z.string() });
