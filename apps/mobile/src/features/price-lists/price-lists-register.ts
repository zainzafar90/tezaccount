import { toMinor } from '@tezaccount/shared';
import { z } from 'zod';
import { formatRupees } from '../../design/money';
import type { Badge } from '../../design/status-badge';

const PAGE_SIZE = 30;
const validId = z.string().uuid();

export const priceListSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  isDefault: z.boolean(),
  status: z.string(),
  productCount: z.number().int().nonnegative(),
  customerCount: z.number().int().nonnegative(),
});

export type PriceListSummary = z.infer<typeof priceListSummarySchema>;

export const priceListsOverviewSchema = z.object({
  total: z.number().int().nonnegative(),
  priceLists: z.array(priceListSummarySchema),
});

export const priceListDetailSchema = z.object({
  priceList: priceListSummarySchema,
});

export const priceListProductsSchema = z.object({
  total: z.number().int().nonnegative(),
  products: z.array(z.object({
    id: z.string().uuid(),
    code: z.string(),
    name: z.string(),
    salePrice: z.string(),
    customPrice: z.string().nullable(),
    overrideDiscounts: z.boolean().nullable(),
  })),
});

export type PriceListProductRow = z.infer<typeof priceListProductsSchema>['products'][number];

export const priceListCustomersSchema = z.object({
  total: z.number().int().nonnegative(),
  customers: z.array(z.object({
    id: z.string().uuid(),
    name: z.string(),
    accountNumber: z.string(),
    assigned: z.boolean(),
  })),
});

export type PriceListCustomerRow = z.infer<typeof priceListCustomersSchema>['customers'][number];

export function priceListsPath(search: string, offset: number): string {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
  const q = search.trim();

  if (q) {
    params.set('q', q);
  }

  return `/api/inventory/price-lists?${params.toString()}`;
}

export function priceListDetailPath(priceListId: string): string {
  return `/api/inventory/price-lists/${validId.parse(priceListId)}`;
}

export function priceListProductsPath(priceListId: string, search: string, offset: number): string {
  const id = validId.parse(priceListId);
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset), customOnly: '1' });
  const q = search.trim();

  if (q) {
    params.set('q', q);
  }

  return `/api/inventory/price-lists/${id}/products?${params.toString()}`;
}

export function priceListCustomersPath(priceListId: string, search: string, offset: number): string {
  const id = validId.parse(priceListId);
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset), assignedOnly: '1' });
  const q = search.trim();

  if (q) {
    params.set('q', q);
  }

  return `/api/inventory/price-lists/${id}/customers?${params.toString()}`;
}

export function nextPageOffset(loaded: number, total: number, offset: number): number | undefined {
  const next = offset + loaded;

  return loaded > 0 && next < total ? next : undefined;
}

export function priceListBadge(list: Pick<PriceListSummary, 'status' | 'isDefault'>): Badge {
  if (list.status !== 'active') {
    return { label: 'Archived', tone: 'neutral' };
  }

  if (list.isDefault) {
    return { label: 'Default', tone: 'ok' };
  }

  return { label: 'Active', tone: 'info' };
}

export function priceListCountsLabel(productCount: number, customerCount: number): string {
  const rates = `${productCount} ${productCount === 1 ? 'rate' : 'rates'}`;
  const customers = `${customerCount} ${customerCount === 1 ? 'customer' : 'customers'}`;

  return `${rates} · ${customers}`;
}

export function formatCatalogDecimal(value: string): string {
  return formatRupees(toMinor(value));
}

export function priceListRateDetail(row: Pick<PriceListProductRow, 'code' | 'salePrice' | 'overrideDiscounts'>): string {
  const parts = [row.code, `Base ${formatCatalogDecimal(row.salePrice)}`];

  if (row.overrideDiscounts) {
    parts.push('No extra discount');
  }

  return parts.join(' · ');
}
