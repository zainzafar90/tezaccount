import { and, desc, eq, gt, gte, inArray, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import { customers, salesInvoices, salesReceipts, type TezAccountTx } from '@tezaccount/db';
import { type ListRanges } from '@tezaccount/shared';
import { listAmountRange, listDocumentReference, listNumberRange } from '../../infra/list-range.helper.js';
import { buildAllowlistedOrder, type SortDirection } from '../../infra/list-sort.helper.js';
import { buildSearchTextTokenSql, escapeLikeToken, type ParsedPageQuery } from '../../infra/pagination.helper.js';
import { mergeFilterValues } from '../../infra/query-list.helper.js';

const MAX_INLINED_CUSTOMER_SEARCH_IDS = 500;

type SalesDocumentFilters = ListRanges & Pick<ParsedPageQuery,
  'q' | 'customerId' | 'customerIds' | 'dateFrom' | 'dateTo' | 'sortBy' | 'sortDir' | 'documentStatus' | 'documentStatuses'
> & { matchedCustomerIds?: string[] };

export type SalesInvoiceFilterOpts = SalesDocumentFilters & Pick<ParsedPageQuery, 'docType' | 'statusFilter' | 'statusFilters'>;
export type SalesReceiptFilterOpts = SalesDocumentFilters & Pick<ParsedPageQuery, 'paymentMode' | 'paymentModes' | 'bankAccountId' | 'bankAccountIds'>;

/* Trailing slash means exact customer name */
export function exactCustomerName(q?: string): string | undefined {
  const trimmed = q?.trim() ?? '';

  if (!trimmed.endsWith('/')) {
    return undefined;
  }

  return trimmed.replace(/\/+$/, '').trim().toLowerCase() || undefined;
}

export async function resolveSearchCustomerIdsTx(tx: TezAccountTx, organizationId: string, q?: string): Promise<string[] | undefined> {
  const trimmed = q?.trim();

  if (!trimmed || exactCustomerName(trimmed)) {
    return undefined;
  }

  const esc = '%' + escapeLikeToken(trimmed.toLowerCase()) + '%';
  const customerTokens = buildSearchTextTokenSql(trimmed);
  const rows = await tx.select({ id: customers.id }).from(customers)
    .where(and(eq(customers.organizationId, organizationId), or(customerTokens, sql`LOWER(${customers.mobile}) LIKE ${esc}`)))
    .limit(MAX_INLINED_CUSTOMER_SEARCH_IDS + 1);

  return rows.length > MAX_INLINED_CUSTOMER_SEARCH_IDS ? undefined : rows.map((r) => r.id);
}

function combineOr(clauses: SQL[]): SQL | undefined {
  if (clauses.length === 0) {
    return undefined;
  }

  return clauses.length === 1 ? clauses[0] : or(...clauses);
}

function documentSearch(organizationId: string, kind: 'invoices' | 'receipts', q: string, matchedCustomerIds?: string[]): SQL | undefined {
  const invoice = kind === 'invoices';
  const table = invoice ? salesInvoices : salesReceipts;
  const number = invoice ? salesInvoices.invoiceNumber : salesReceipts.voucherNo;
  const exactName = exactCustomerName(q);

  if (exactName) {
    return sql`${table.customerId} IN (
      SELECT c.id FROM customers c WHERE c.organization_id = ${organizationId} AND LOWER(TRIM(c.business_name)) = ${exactName}
    )`;
  }

  const esc = '%' + escapeLikeToken(q.toLowerCase()) + '%';
  const docClauses: SQL[] = [
    sql`LOWER(${number}) LIKE ${esc}`,
    sql`LOWER(${table.reference}) LIKE ${esc}`,
    sql`LOWER(${table.notes}) LIKE ${esc}`,
  ];

  if (matchedCustomerIds !== undefined) {
    if (matchedCustomerIds.length > 0) {
      docClauses.push(inArray(table.customerId, matchedCustomerIds));
    }

    return or(...docClauses);
  }

  const customerTokens = buildSearchTextTokenSql(q, 'c.search_text');

  return or(
    ...docClauses,
    sql`${table.customerId} IN (
      SELECT c.id FROM customers c WHERE c.organization_id = ${organizationId}
      AND (${customerTokens} OR LOWER(c.mobile) LIKE ${esc})
    )`
  );
}

function salesDocumentWhere(organizationId: string, kind: 'invoices' | 'receipts', opts: SalesDocumentFilters) {
  const invoice = kind === 'invoices';
  const table = invoice ? salesInvoices : salesReceipts;
  const number = invoice ? salesInvoices.invoiceNumber : salesReceipts.voucherNo;
  const date = invoice ? salesInvoices.invoiceDate : salesReceipts.receiptDate;
  const amount = invoice ? salesInvoices.totalMinor : salesReceipts.cashAmountMinor;
  const balance = invoice ? salesInvoices.balanceDueMinor : salesReceipts.unallocatedMinor;
  const q = opts.q?.trim();

  return and(
    eq(table.organizationId, organizationId), q ? documentSearch(organizationId, kind, q, opts.matchedCustomerIds) : undefined,
    listDocumentReference(table.reference, opts.docNo), opts.customerId ? eq(table.customerId, opts.customerId) : undefined,
    opts.customerIds?.length ? inArray(table.customerId, opts.customerIds) : undefined,
    opts.dateFrom ? gte(date, opts.dateFrom) : undefined, opts.dateTo ? lte(date, opts.dateTo) : undefined,
    listNumberRange(number, opts.numberFrom, opts.numberTo), listAmountRange(amount, opts.minAmount, opts.maxAmount),
    listAmountRange(balance, opts.minBalance, opts.maxBalance)
  );
}

export const openInvoice = and(
  eq(salesInvoices.docType, 'SI'), inArray(salesInvoices.status, ['approved', 'partially_paid']), gt(salesInvoices.balanceDueMinor, 0n)
);

export function buildSalesInvoicesWhere(organizationId: string, allowedDocTypes: Array<'SI' | 'SC'>, today: string, opts: SalesInvoiceFilterOpts = {}) {
  const grouped = mergeFilterValues(opts.statusFilters, opts.statusFilter, 'all') ?? [];
  const states = mergeFilterValues(opts.documentStatuses, opts.documentStatus, 'all') ?? [];
  const statusClauses: SQL[] = [];

  for (const g of grouped) {
    if (g === 'open' && openInvoice) {
      statusClauses.push(openInvoice);
    } else if (g === 'paid') {
      statusClauses.push(sql`${salesInvoices.balanceDueMinor} <= 0 AND ${salesInvoices.status} <> 'voided'`);
    }
  }

  for (const s of states) {
    if (s === 'overdue') {
      const overdue = and(openInvoice, lt(salesInvoices.dueDate, today));

      if (overdue) {
        statusClauses.push(overdue);
      }
    } else {
      statusClauses.push(eq(salesInvoices.status, s));
    }
  }

  return and(
    salesDocumentWhere(organizationId, 'invoices', opts),
    allowedDocTypes.length < 2 ? inArray(salesInvoices.docType, allowedDocTypes) : undefined,
    opts.docType ? eq(salesInvoices.docType, opts.docType) : undefined,
    combineOr(statusClauses)
  );
}

export function buildSalesReceiptsWhere(organizationId: string, opts: SalesReceiptFilterOpts = {}) {
  const modes = mergeFilterValues(opts.paymentModes, opts.paymentMode, 'all');
  const banks = mergeFilterValues(opts.bankAccountIds, opts.bankAccountId);
  const states = mergeFilterValues(opts.documentStatuses, opts.documentStatus, 'all') ?? [];
  const stateClauses: SQL[] = [];

  for (const s of states) {
    if (s === 'unallocated') {
      const unalloc = and(eq(salesReceipts.status, 'posted'), gt(salesReceipts.unallocatedMinor, 0n));

      if (unalloc) {
        stateClauses.push(unalloc);
      }
    } else {
      stateClauses.push(eq(salesReceipts.status, s));
    }
  }

  return and(
    salesDocumentWhere(organizationId, 'receipts', opts),
    modes ? inArray(salesReceipts.paymentMode, modes) : undefined,
    banks ? inArray(salesReceipts.bankAccountId, banks) : undefined,
    combineOr(stateClauses)
  );
}

export function salesDocumentOrder(kind: 'invoices' | 'receipts', sortBy?: string, sortDir?: SortDirection): SQL[] {
  const invoice = kind === 'invoices';
  const table = invoice ? salesInvoices : salesReceipts;
  const date = invoice ? salesInvoices.invoiceDate : salesReceipts.receiptDate;
  const fields = invoice ? {
    dueDate: salesInvoices.dueDate, number: salesInvoices.invoiceNumber, total: salesInvoices.totalMinor,
    balanceDue: salesInvoices.balanceDueMinor, docType: salesInvoices.docType, tax: salesInvoices.taxMinor,
    subtotal: salesInvoices.subtotalMinor, discount: salesInvoices.discountMinor,
  } : {
    voucherNo: salesReceipts.voucherNo, cashAmount: salesReceipts.cashAmountMinor, totalSettled: salesReceipts.totalSettledMinor,
    paymentMode: salesReceipts.paymentMode, whtAmount: salesReceipts.whtAmountMinor, unallocated: salesReceipts.unallocatedMinor,
  };

  return buildAllowlistedOrder({
    map: { ...fields, date, reference: table.reference, status: table.status, createdAt: table.createdAt, customer: customers.businessName, accountNumber: customers.accountNumber },
    sortBy, sortDir, fallback: [desc(date), desc(table.createdAt), desc(table.id)], tieBreaker: table.id, dateTieBreaker: table.createdAt,
  });
}
