import { z } from 'zod';
import { businessDate } from '../../core/business-date';
import { readMinor } from '../../design/money';
import type { QueuedSale } from '../pos/pos-queue';
import type { InvoiceRow, SalesRow } from '../sales/sales-register';

const minor = z.string().regex(/^-?\d+$/).nullish();
const kpis = z.object({
  todaySalesCount: z.number().int().nullable(),
  todaySalesAmount: z.number().nullable(),
  todaySalesAmountMinor: minor,
  receivablesOpen: z.number().nullable(),
  receivablesOpenMinor: minor,
  overdueCustomersCount: z.number().int().nullable(),
  payablesOpenBills: z.number().nullable(),
  payablesOpenBillsMinor: minor,
});

export const dashboardSchema = z.object({ kpis }).transform(({ kpis: data }) => ({
  sales: data.todaySalesAmount === null ? null : readMinor(data.todaySalesAmount, data.todaySalesAmountMinor),
  count: data.todaySalesCount,
  receivables: data.receivablesOpen === null ? null : readMinor(data.receivablesOpen, data.receivablesOpenMinor),
  overdue: data.overdueCustomersCount,
  payables: data.payablesOpenBills === null ? null : readMinor(data.payablesOpenBills, data.payablesOpenBillsMinor),
}));

export type Dashboard = z.infer<typeof dashboardSchema>;

export function posWindow(now: Date, week: boolean) {
  const start = new Date(now);

  if (week) {
    start.setUTCDate(start.getUTCDate() - 6);
  }

  return { dateFrom: businessDate(start), dateTo: businessDate(now) };
}

export function mergePosSales(
  queue: readonly QueuedSale[],
  server: readonly SalesRow[] | undefined,
  { dateFrom, dateTo }: ReturnType<typeof posWindow>
): (QueuedSale | InvoiceRow)[] {
  const local = queue.filter((sale) => sale.status !== 'synced' ||
    (!server && sale.payload.saleDate >= dateFrom && sale.payload.saleDate <= dateTo));
  const pending = new Set(local.map((sale) => `POS:${sale.payload.clientOfflineId}`));
  const ids = new Set<string>();
  const invoices: InvoiceRow[] = [];

  for (const row of server ?? []) {
    if (row.docType !== 'SI' || pending.has(row.reference) || ids.has(row.id)) {
      continue;
    }

    /* Reference search also matches words like deposit. */
    if (row.reference === 'POS Counter Sale' || row.reference.startsWith('POS:')) {
      ids.add(row.id);
      invoices.push(row);
    }
  }

  return [...local, ...invoices];
}

const COST_LAYER_STOCK_RE = /^Insufficient stock in cost layers:\s*requested\s+([^,]+),\s*available\s+(.+)$/i;

export function friendlySaleError(reason: string): string {
  const trimmed = reason.trim();
  const match = COST_LAYER_STOCK_RE.exec(trimmed);

  if (match) {
    return `Not enough stock (need ${match[1]}, ${match[2]} available)`;
  }

  return trimmed;
}
