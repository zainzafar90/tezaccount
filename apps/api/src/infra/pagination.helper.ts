import { and, sql, type SQL } from 'drizzle-orm';
import { z } from '@hono/zod-openapi';
import { isoDateSchema, validListRanges, type ListRanges } from '@tezaccount/shared';
import { DomainError } from './errors.js';
import type { SortDirection } from './list-sort.helper.js';
import { enumListSchema, splitCsv, uuidListSchema } from './query-list.helper.js';

export type SearchTextColumn = 'search_text' | 'c.search_text' | 's.search_text' | 'p.search_text';

const SEARCH_COLUMN_MAP: Record<SearchTextColumn, SQL> = {
  search_text: sql`search_text`, 'c.search_text': sql`c.search_text`,
  's.search_text': sql`s.search_text`, 'p.search_text': sql`p.search_text`,
};
const PAYMENT_MODE_VALUES = ['all', 'cash', 'bank_transfer', 'cheque', 'wallet', 'online_wallet', 'card', 'pdc', 'contra'] as const;
const DOC_STATUS_VALUES = ['all', 'posted', 'voided', 'approved', 'partially_paid', 'paid', 'overdue', 'unallocated'] as const;
const STATUS_FILTER_VALUES = ['all', 'open', 'paid'] as const;
const STOCK_FILTER_VALUES = ['all', 'in_stock', 'low_stock', 'out_of_stock', 'oversold'] as const;

export type PaymentModeQuery = (typeof PAYMENT_MODE_VALUES)[number];
export type DocumentStatusQuery = (typeof DOC_STATUS_VALUES)[number];
export type StatusFilterQuery = (typeof STATUS_FILTER_VALUES)[number];
export type StockFilterQuery = (typeof STOCK_FILTER_VALUES)[number];

const uuidList = uuidListSchema(50);

const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).max(1_000_000).optional(),
  q: z.string().max(120).optional(),
  slim: z.enum(['0', '1', 'true', 'false']).optional(),
  docType: z.enum(['SI', 'SC']).optional(),
  statusFilter: z.enum(STATUS_FILTER_VALUES).optional(),
  statusFilters: enumListSchema(STATUS_FILTER_VALUES),
  status: z.enum(['active', 'inactive', 'archived', 'all']).optional(),
  stockFilter: z.enum(STOCK_FILTER_VALUES).optional(),
  stockFilters: enumListSchema(STOCK_FILTER_VALUES),
  categoryId: z.string().uuid().optional(),
  categoryIds: uuidList,
  brandId: z.string().uuid().optional(),
  brandIds: uuidList,
  familyId: z.string().uuid().optional(),
  familyIds: uuidList,
  businessUnitId: z.string().uuid().optional(),
  businessUnitIds: uuidList,
  entity: z.enum(['customers', 'suppliers', 'products']).optional(),
  customerId: z.string().uuid().optional(),
  customerIds: uuidList,
  supplierId: z.string().uuid().optional(),
  supplierIds: uuidList,
  paymentMode: z.enum(PAYMENT_MODE_VALUES).optional(),
  paymentModes: enumListSchema(PAYMENT_MODE_VALUES),
  tab: z.enum(['bills', 'orders', 'payments']).optional(),
  sortBy: z.string().regex(/^[a-zA-Z0-9_]{1,40}$/).optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
  dateFrom: isoDateSchema.optional(),
  dateTo: isoDateSchema.optional(),
  docNo: z.string().trim().max(120).optional(),
  numberFrom: z.string().trim().max(80).optional(),
  numberTo: z.string().trim().max(80).optional(),
  documentStatus: z.enum(DOC_STATUS_VALUES).optional(),
  documentStatuses: enumListSchema(DOC_STATUS_VALUES),
  bankAccountId: z.string().uuid().optional(),
  bankAccountIds: uuidList,
  minAmount: z.string().optional(),
  maxAmount: z.string().optional(),
  minBalance: z.string().optional(),
  maxBalance: z.string().optional(),
}).refine(validListRanges);

export interface ParsedPageQuery extends ListRanges {
  limit?: number;
  offset: number;
  q?: string;
  slim: boolean;
  docType?: 'SI' | 'SC';
  statusFilter?: StatusFilterQuery;
  statusFilters?: StatusFilterQuery[];
  recordStatus?: 'active' | 'inactive' | 'all';
  stockFilter?: StockFilterQuery;
  stockFilters?: StockFilterQuery[];
  categoryId?: string;
  categoryIds?: string[];
  brandId?: string;
  brandIds?: string[];
  familyId?: string;
  familyIds?: string[];
  businessUnitId?: string;
  businessUnitIds?: string[];
  entity?: 'customers' | 'suppliers' | 'products';
  customerId?: string;
  customerIds?: string[];
  supplierId?: string;
  supplierIds?: string[];
  documentStatus?: DocumentStatusQuery;
  documentStatuses?: DocumentStatusQuery[];
  bankAccountId?: string;
  bankAccountIds?: string[];
  paymentMode?: PaymentModeQuery;
  paymentModes?: PaymentModeQuery[];
  tab?: 'bills' | 'orders' | 'payments';
  sortBy?: string;
  sortDir?: SortDirection;
  dateFrom?: string;
  dateTo?: string;
  isActive: boolean;
}

export function escapeLikeToken(token: string): string {
  return token.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

export function buildSearchTextTokenSql(rawQuery: string, columnKey: SearchTextColumn = 'search_text'): SQL | undefined {
  const tokens = rawQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);

  if (tokens.length === 0) {
    return undefined;
  }

  const col = SEARCH_COLUMN_MAP[columnKey];
  const parts = tokens.map((tok) => sql`${col} LIKE ${`%${escapeLikeToken(tok)}%`} ESCAPE '\\'`);

  return parts.length === 1 ? parts[0] : and(...parts);
}

export function parseListPageQuery(raw: Record<string, string | undefined>): ParsedPageQuery {
  const cleaned: Record<string, string | undefined> = {};

  for (const [k, v] of Object.entries(raw)) {
    if (k === 'q') {
      cleaned[k] = v;
    } else if (v !== undefined && v !== '') {
      cleaned[k] = v;
    } else {
      cleaned[k] = undefined;
    }
  }

  const parsed = pageQuerySchema.safeParse(cleaned);

  if (!parsed.success) {
    throw new DomainError('Invalid pagination or filter query parameters', 400, 'INVALID_PAGINATION');
  }

  const d = parsed.data;
  const slim = d.slim === '1' || d.slim === 'true';
  const q = d.q?.trim() || undefined;
  const recordStatus: 'active' | 'inactive' | 'all' | undefined = d.status === 'archived' ? 'inactive' : d.status;
  const lists = {
    statusFilters: splitCsv<StatusFilterQuery>(d.statusFilters),
    stockFilters: splitCsv<StockFilterQuery>(d.stockFilters),
    categoryIds: splitCsv(d.categoryIds),
    brandIds: splitCsv(d.brandIds),
    familyIds: splitCsv(d.familyIds),
    businessUnitIds: splitCsv(d.businessUnitIds),
    customerIds: splitCsv(d.customerIds),
    supplierIds: splitCsv(d.supplierIds),
    documentStatuses: splitCsv<DocumentStatusQuery>(d.documentStatuses),
    bankAccountIds: splitCsv(d.bankAccountIds),
    paymentModes: splitCsv<PaymentModeQuery>(d.paymentModes),
  };
  const hasFilter =
    Boolean(d.docNo || d.numberFrom || d.numberTo || d.documentStatus || d.bankAccountId) ||
    Boolean(d.minAmount || d.maxAmount || d.minBalance || d.maxBalance) ||
    Boolean(d.docType || recordStatus || d.entity || d.tab || d.sortBy || d.dateFrom || d.dateTo) ||
    Boolean((d.statusFilter && d.statusFilter !== 'all') || (d.stockFilter && d.stockFilter !== 'all')) ||
    Boolean(d.categoryId || d.brandId || d.familyId || d.businessUnitId || d.customerId || d.supplierId) ||
    Boolean(d.paymentMode && d.paymentMode !== 'all') ||
    Object.values(lists).some(Boolean);
  const isActive = d.limit !== undefined || slim || Boolean(q) || hasFilter;

  return {
    limit: d.limit, offset: d.offset ?? 0, q, slim, docType: d.docType, statusFilter: d.statusFilter,
    recordStatus, stockFilter: d.stockFilter, categoryId: d.categoryId, brandId: d.brandId, familyId: d.familyId,
    businessUnitId: d.businessUnitId, entity: d.entity, customerId: d.customerId, supplierId: d.supplierId,
    paymentMode: d.paymentMode, tab: d.tab, sortBy: d.sortBy, sortDir: d.sortDir, dateFrom: d.dateFrom, dateTo: d.dateTo,
    docNo: d.docNo, numberFrom: d.numberFrom, numberTo: d.numberTo, documentStatus: d.documentStatus,
    bankAccountId: d.bankAccountId, minAmount: d.minAmount, maxAmount: d.maxAmount,
    minBalance: d.minBalance, maxBalance: d.maxBalance, ...lists, isActive,
  };
}

export function resolvePage(page: { limit?: number; offset: number }, fallbackLimit = 50): { limit: number; offset: number } {
  return { limit: page.limit ?? fallbackLimit, offset: page.offset };
}
