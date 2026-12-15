import { z } from '@hono/zod-openapi';
import { isoDateSchema } from '@tezaccount/shared';
import type { VoucherPdfTemplate } from './voucher-pdf.renderer.js';

const boolFlag = z.enum(['0', '1', 'true', 'false']).optional();

export const invoicePdfQuery = z.object({ template: z.enum(['a4', 'a4_en', 'mini', 'mini80mm', 'urdu', 'delivery_note', 'journal_fifo']).default('a4'), download: boolFlag });
export const voucherPdfQuery = z.object({ template: z.enum(['a4', 'mini', 'mini80mm']).default('a4'), download: boolFlag });
export const statementPdfQuery = z
  .object({ fromDate: isoDateSchema.optional(), toDate: isoDateSchema.optional(), detailed: boolFlag, download: boolFlag })
  .refine((q) => !q.fromDate || !q.toDate || q.fromDate <= q.toDate, { message: 'fromDate must be on or before toDate' });

export function voucherTemplate(raw: z.infer<typeof voucherPdfQuery>['template']): VoucherPdfTemplate {
  return raw === 'mini' ? 'mini80mm' : raw;
}

export function isTruthyFlag(raw: string | undefined): boolean {
  return raw === '1' || raw === 'true';
}
