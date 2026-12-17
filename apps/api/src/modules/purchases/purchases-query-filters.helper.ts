import { and, desc, eq, gte, inArray, lte, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { purchaseOrders, supplierBills, supplierPayments, suppliers } from '@tezaccount/db';
import type { ListRanges } from '@tezaccount/shared';
import { listAmountRange, listDocumentReference, listNumberRange } from '../../infra/list-range.helper.js';
import { buildAllowlistedOrder, type SortDirection } from '../../infra/list-sort.helper.js';
import { buildSearchTextTokenSql, escapeLikeToken } from '../../infra/pagination.helper.js';
import { mergeFilterValues } from '../../infra/query-list.helper.js';

export interface PurchasesFilterOpts extends ListRanges {
  registerOnly?: boolean;
  filter?: string;
  filters?: string[];
  bankAccountId?: string;
  bankAccountIds?: string[];
  limit?: number;
  offset?: number;
  slim?: boolean;
  q?: string;
  tab?: 'bills' | 'orders' | 'payments';
  supplierId?: string;
  supplierIds?: string[];
  statusFilter?: 'all' | 'open' | 'paid';
  statusFilters?: Array<'all' | 'open' | 'paid'>;
  paymentMode?: string;
  paymentModes?: string[];
  dateFrom?: string;
  dateTo?: string;
  sortBy?: string;
  sortDir?: SortDirection;
}

function searchClause(organizationId: string, q: string | undefined, supplierId: SQL | AnyColumn, columns: Array<SQL | AnyColumn>) {
  const term = (q ?? '').trim();

  if (!term) {
    return undefined;
  }

  const esc = `%${escapeLikeToken(term.toLowerCase())}%`;
  const supTok = buildSearchTextTokenSql(term, 's.search_text');

  return or(
    ...columns.map((column) => sql`LOWER(COALESCE(${column}, '')) LIKE ${esc} ESCAPE '\\'`),
    sql`${supplierId} IN (SELECT s.id FROM suppliers s WHERE s.organization_id = ${organizationId} AND (${supTok ?? sql`TRUE`} OR LOWER(s.mobile) LIKE ${esc}))`
  ) ?? sql`TRUE`;
}

function commonClauses(
  organizationId: string,
  opts: PurchasesFilterOpts | undefined,
  table: { supplierId: AnyColumn; date: AnyColumn; search: Array<SQL | AnyColumn> }
) {
  return [
    searchClause(organizationId, opts?.q, table.supplierId, table.search),
    opts?.supplierId ? eq(table.supplierId, opts.supplierId) : undefined,
    opts?.supplierIds?.length ? inArray(table.supplierId, opts.supplierIds) : undefined,
    opts?.dateFrom ? gte(table.date, opts.dateFrom) : undefined,
    opts?.dateTo ? lte(table.date, opts.dateTo) : undefined,
  ];
}

export function buildPurchaseBillsWhere(
  organizationId: string,
  billTypes: Array<'VI' | 'VC'>,
  opts?: PurchasesFilterOpts
): SQL | undefined {
  const base = and(
    eq(supplierBills.organizationId, organizationId),
    billTypes.length === 1 ? eq(supplierBills.docType, billTypes[0] ?? 'VI') : undefined
  );

  if (opts?.tab && opts.tab !== 'bills') {
    return base;
  }

  const statusValues = mergeFilterValues(opts?.statusFilters, opts?.statusFilter, 'all') ?? [];
  const billFilterValues = mergeFilterValues(opts?.filters, opts?.filter);
  let status: SQL | undefined;

  if (statusValues.length === 1) {
    status = sql`${supplierBills.balanceDueMinor} ${statusValues[0] === 'open' ? sql`>` : sql`<=`} 0 AND ${supplierBills.status} <> 'voided'`;
  } else if (statusValues.length > 1) {
    status = sql`${supplierBills.status} <> 'voided'`;
  }

  return and(base,
    ...commonClauses(organizationId, opts, {
      supplierId: supplierBills.supplierId, date: supplierBills.billDate,
      search: [supplierBills.billNumber, supplierBills.reference, supplierBills.notes, supplierBills.shipmentRef],
    }),
    status,
    billFilterValues ? inArray(supplierBills.docType, billFilterValues) : undefined,
    listDocumentReference(supplierBills.reference, opts?.docNo),
    listNumberRange(supplierBills.billNumber, opts?.numberFrom, opts?.numberTo),
    listAmountRange(supplierBills.totalMinor, opts?.minAmount, opts?.maxAmount),
    listAmountRange(supplierBills.balanceDueMinor, opts?.minBalance, opts?.maxBalance)
  );
}

export function buildPurchasePaymentsWhere(organizationId: string, opts?: PurchasesFilterOpts): SQL | undefined {
  const base = eq(supplierPayments.organizationId, organizationId);

  if (opts?.tab && opts.tab !== 'payments') {
    return and(base);
  }

  const modes = mergeFilterValues(opts?.paymentModes, opts?.paymentMode, 'all');
  const banks = mergeFilterValues(opts?.bankAccountIds, opts?.bankAccountId);
  const statuses = mergeFilterValues(opts?.filters, opts?.filter);

  return and(base,
    ...commonClauses(organizationId, opts, {
      supplierId: supplierPayments.supplierId, date: supplierPayments.paymentDate,
      search: [supplierPayments.voucherNo, supplierPayments.reference, supplierPayments.notes],
    }),
    modes ? inArray(supplierPayments.paymentMode, modes) : undefined,
    banks ? inArray(supplierPayments.bankAccountId, banks) : undefined,
    statuses ? inArray(supplierPayments.status, statuses) : undefined,
    listDocumentReference(supplierPayments.reference, opts?.docNo),
    listNumberRange(supplierPayments.voucherNo, opts?.numberFrom, opts?.numberTo),
    listAmountRange(supplierPayments.totalSettledMinor, opts?.minAmount, opts?.maxAmount),
    listAmountRange(supplierPayments.unallocatedMinor, opts?.minBalance, opts?.maxBalance)
  );
}

export function buildPurchaseOrdersWhere(organizationId: string, opts?: PurchasesFilterOpts): SQL | undefined {
  const base = eq(purchaseOrders.organizationId, organizationId);

  if (opts?.tab && opts.tab !== 'orders') {
    return and(base);
  }

  const statuses = mergeFilterValues(opts?.filters, opts?.filter);

  return and(base,
    ...commonClauses(organizationId, opts, {
      supplierId: purchaseOrders.supplierId, date: purchaseOrders.orderDate,
      search: [purchaseOrders.poNumber, purchaseOrders.notes, purchaseOrders.shipmentRef],
    }),
    statuses ? inArray(purchaseOrders.status, statuses) : undefined,
    listNumberRange(purchaseOrders.poNumber, opts?.numberFrom, opts?.numberTo),
    listAmountRange(purchaseOrders.totalMinor, opts?.minAmount, opts?.maxAmount)
  );
}

export function buildPurchasesOrders(hideCost: boolean, opts?: PurchasesFilterOpts) {
  const billOrder = buildAllowlistedOrder({
    map: {
      number: supplierBills.billNumber, date: supplierBills.billDate, dueDate: supplierBills.dueDate,
      status: supplierBills.status, supplier: suppliers.businessName,
      ...(hideCost ? {} : { total: supplierBills.totalMinor, balanceDue: supplierBills.balanceDueMinor }),
    },
    sortBy: !opts?.tab || opts.tab === 'bills' ? opts?.sortBy : undefined, sortDir: opts?.sortDir,
    fallback: [desc(supplierBills.billDate), desc(supplierBills.createdAt), desc(supplierBills.id)],
    tieBreaker: supplierBills.id,
    dateTieBreaker: supplierBills.createdAt,
  });
  const payOrder = buildAllowlistedOrder({
    map: {
      voucherNo: supplierPayments.voucherNo, date: supplierPayments.paymentDate, supplier: suppliers.businessName,
      paymentMode: supplierPayments.paymentMode,
      ...(hideCost ? {} : { cashAmount: supplierPayments.cashAmountMinor, wht: supplierPayments.whtAmountMinor, totalSettled: supplierPayments.totalSettledMinor }),
    },
    sortBy: opts?.tab === 'payments' ? opts?.sortBy : undefined, sortDir: opts?.sortDir,
    fallback: [desc(supplierPayments.paymentDate), desc(supplierPayments.createdAt), desc(supplierPayments.id)],
    tieBreaker: supplierPayments.id,
    dateTieBreaker: supplierPayments.createdAt,
  });
  const poOrder = buildAllowlistedOrder({
    map: {
      number: purchaseOrders.poNumber, date: purchaseOrders.orderDate, status: purchaseOrders.status, supplier: suppliers.businessName,
      ...(hideCost ? {} : { total: purchaseOrders.totalMinor }),
    },
    sortBy: opts?.tab === 'orders' ? opts?.sortBy : undefined, sortDir: opts?.sortDir,
    fallback: [desc(purchaseOrders.orderDate), desc(purchaseOrders.createdAt), desc(purchaseOrders.id)],
    tieBreaker: purchaseOrders.id,
    dateTieBreaker: purchaseOrders.createdAt,
  });

  return { billOrder, payOrder, poOrder };
}

export const PURCHASE_SUMMARY = {
  bills: {
    openBills: sql<number>`COUNT(*) FILTER (WHERE ${supplierBills.docType} = 'VI' AND ${supplierBills.status} NOT IN ('voided', 'draft') AND ${supplierBills.balanceDueMinor} > 0)::int`,
    totalBills: sql<number>`COUNT(*)::int`,
    payable: sql<string>`COALESCE(SUM(CASE WHEN ${supplierBills.docType} = 'VC' THEN -${supplierBills.balanceDueMinor}
      ELSE ${supplierBills.balanceDueMinor} END) FILTER (WHERE ${supplierBills.status} NOT IN ('voided', 'draft')), 0)::text`,
  },
  orders: {
    openOrders: sql<number>`COUNT(*) FILTER (WHERE ${purchaseOrders.status} NOT IN ('fulfilled', 'voided', 'rejected', 'pending_approval'))::int`,
    totalOrders: sql<number>`COUNT(*)::int`,
  },
  payments: {
    totalPaid: sql<string>`COALESCE(SUM(${supplierPayments.totalSettledMinor}) FILTER (WHERE ${supplierPayments.status} <> 'voided'), 0)::text`,
    totalPayments: sql<number>`COUNT(*)::int`,
  },
};
