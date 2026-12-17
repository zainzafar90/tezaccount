import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  businessUnits,
  claims,
  customers,
  products,
  salesInvoices,
  suppliers,
  withTenantTx,
  type TezAccountDb,
} from '@tezaccount/db';
import { minorToDecimalString } from '@tezaccount/shared';
import { buildAllowlistedOrder, type SortDirection } from '../../infra/list-sort.helper.js';
import { escapeLikeToken } from '../../infra/pagination.helper.js';
import { mergeFilterValues } from '../../infra/query-list.helper.js';
import { resolveOrgBaseCurrencyTx } from '../fx/fx-context.helper.js';
import { resolveSupplierRmaStatus } from './supplier-rma-status.js';

export type ClaimStatusFilter = 'all' | 'open' | 'settled' | 'rejected';

export interface ListClaimsQuery {
  limit?: number;
  offset?: number;
  q?: string;
  claimNumber?: string;
  status?: ClaimStatusFilter;
  statuses?: ClaimStatusFilter[];
  customerId?: string;
  customerIds?: string[];
  sortBy?: string;
  sortDir?: SortDirection;
}

export interface ClaimRegisterRowDto {
  id: string;
  claimNumber: string;
  claimDate: string;
  createdAt: string;
  updatedAt: string;
  customerId: string | null;
  customerName: string | null;
  customerAccountNo: string | null;
  sourceInvoiceId: string | null;
  sourceInvoiceNumber: string | null;
  productId: string;
  productName: string;
  productCode: string;
  businessUnitName: string;
  qty: number;
  serialNumber: string | null;
  resolution: string;
  approvedAmountMinor: string;
  approvedAmountMajor: string;
  eligibilityStatus: string;
  claimStatus: string;
  supplierId: string | null;
  supplierName: string | null;
  supplierRmaStatus: string;
  reason: string;
  notes: string | null;
}

const OPEN_CLAIM_STATUSES = ['logged', 'inspected', 'approved'] as const;

export async function listWarrantyClaims(
  db: TezAccountDb,
  organizationId: string,
  query: ListClaimsQuery = {}
) {
  const limit = Math.min(Math.max(query.limit ?? 50, 1), 500);
  const offset = Math.max(query.offset ?? 0, 0);
  const needle = query.q?.trim().toLowerCase();
  const esc = needle ? `%${escapeLikeToken(needle)}%` : null;
  const activeBuckets = mergeFilterValues(query.statuses, query.status, 'all');
  const expandedStatuses: Array<'logged' | 'inspected' | 'approved' | 'settled' | 'rejected'> = [];

  for (const bucket of activeBuckets ?? []) {
    if (bucket === 'open') {
      expandedStatuses.push(...OPEN_CLAIM_STATUSES);
    } else if (bucket === 'settled' || bucket === 'rejected') {
      expandedStatuses.push(bucket);
    }
  }

  const statusClause = expandedStatuses.length > 0 ? inArray(claims.claimStatus, [...new Set(expandedStatuses)]) : undefined;
  const filterCustomerIds = mergeFilterValues(query.customerIds, query.customerId);

  const searchClause = esc
    ? sql`(
        LOWER(${claims.claimNumber}) LIKE ${esc} ESCAPE '\\'
        OR LOWER(COALESCE(${claims.serialNumber}, '')) LIKE ${esc} ESCAPE '\\'
        OR LOWER(COALESCE(${claims.notes}, '')) LIKE ${esc} ESCAPE '\\'
        OR LOWER(${claims.reason}) LIKE ${esc} ESCAPE '\\'
        OR EXISTS (SELECT 1 FROM products p WHERE p.id = ${claims.productId} AND LOWER(p.name) LIKE ${esc} ESCAPE '\\')
        OR EXISTS (SELECT 1 FROM customers c WHERE c.id = ${claims.customerId} AND LOWER(c.business_name) LIKE ${esc} ESCAPE '\\')
        OR EXISTS (SELECT 1 FROM suppliers s WHERE s.id = ${claims.supplierId} AND LOWER(s.business_name) LIKE ${esc} ESCAPE '\\')
        OR EXISTS (SELECT 1 FROM sales_invoices si WHERE si.id = ${claims.sourceInvoiceId} AND LOWER(si.invoice_number) LIKE ${esc} ESCAPE '\\')
      )`
    : undefined;
  const exactClaim = query.claimNumber?.trim();
  const where = and(
    eq(claims.organizationId, organizationId),
    eq(claims.direction, 'customer_claim'),
    filterCustomerIds ? inArray(claims.customerId, filterCustomerIds) : undefined,
    exactClaim ? eq(claims.claimNumber, exactClaim) : undefined,
    statusClause,
    searchClause
  );

  const order = buildAllowlistedOrder({
    map: { createdAt: claims.createdAt, updatedAt: claims.updatedAt, date: claims.claimDate },
    sortBy: query.sortBy,
    sortDir: query.sortDir,
    fallback: [desc(claims.createdAt), desc(claims.id)],
    tieBreaker: claims.id,
  });

  return withTenantTx(db, organizationId, async (tx) => {
    const [{ baseCurrency, baseDigits }, rows, [agg], [counts]] = await Promise.all([
      resolveOrgBaseCurrencyTx(tx, organizationId),
      tx.select().from(claims).where(where).orderBy(...order).limit(limit).offset(offset),
      tx.select({
        cnt: sql<number>`COUNT(*)::int`,
        approved: sql<string>`COALESCE(SUM(${claims.approvedAmountMinor}), 0)::text`,
      }).from(claims).where(where),
      tx.select({
        allCnt: sql<number>`COUNT(*)::int`,
        openCnt: sql<number>`COUNT(*) FILTER (WHERE ${claims.claimStatus} IN ('logged', 'inspected', 'approved'))::int`,
        settledCnt: sql<number>`COUNT(*) FILTER (WHERE ${claims.claimStatus} = 'settled')::int`,
        rejectedCnt: sql<number>`COUNT(*) FILTER (WHERE ${claims.claimStatus} = 'rejected')::int`,
      }).from(claims).where(and(eq(claims.organizationId, organizationId), eq(claims.direction, 'customer_claim'))),
    ]);

    const productIds = [...new Set(rows.map((r) => r.productId))];
    const unitIds = [...new Set(rows.map((r) => r.businessUnitId))];
    const customerIds = [...new Set(rows.map((r) => r.customerId).filter((v): v is string => Boolean(v)))];
    const supplierIds = [...new Set(rows.map((r) => r.supplierId).filter((v): v is string => Boolean(v)))];
    const invoiceIds = [...new Set(rows.map((r) => r.sourceInvoiceId).filter((v): v is string => Boolean(v)))];

    const [prodRows, unitRows, custRows, supRows, invRows] = await Promise.all([
      productIds.length > 0 ? tx.select({ id: products.id, name: products.name, code: products.code }).from(products).where(inArray(products.id, productIds)) : [],
      unitIds.length > 0 ? tx.select({ id: businessUnits.id, name: businessUnits.name }).from(businessUnits).where(inArray(businessUnits.id, unitIds)) : [],
      customerIds.length > 0 ? tx.select({ id: customers.id, name: customers.businessName, accountNo: customers.accountNumber }).from(customers).where(inArray(customers.id, customerIds)) : [],
      supplierIds.length > 0 ? tx.select({ id: suppliers.id, name: suppliers.businessName }).from(suppliers).where(inArray(suppliers.id, supplierIds)) : [],
      invoiceIds.length > 0 ? tx.select({ id: salesInvoices.id, num: salesInvoices.invoiceNumber }).from(salesInvoices).where(inArray(salesInvoices.id, invoiceIds)) : [],
    ]);

    const prodById = new Map(prodRows.map((p) => [p.id, p]));
    const unitById = new Map(unitRows.map((u) => [u.id, u.name]));
    const custById = new Map(custRows.map((c) => [c.id, c]));
    const supById = new Map(supRows.map((s) => [s.id, s.name]));
    const invById = new Map(invRows.map((i) => [i.id, i.num]));

    const items: ClaimRegisterRowDto[] = rows.map((row) => ({
      id: row.id,
      claimNumber: row.claimNumber,
      claimDate: row.claimDate,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      customerId: row.customerId ?? null,
      customerName: row.customerId ? (custById.get(row.customerId)?.name ?? null) : null,
      customerAccountNo: row.customerId ? (custById.get(row.customerId)?.accountNo ?? null) : null,
      sourceInvoiceId: row.sourceInvoiceId ?? null,
      sourceInvoiceNumber: row.sourceInvoiceId ? (invById.get(row.sourceInvoiceId) ?? null) : null,
      productId: row.productId,
      productName: prodById.get(row.productId)?.name ?? 'Product',
      productCode: prodById.get(row.productId)?.code ?? '',
      businessUnitName: unitById.get(row.businessUnitId) ?? 'Division',
      qty: Number(row.qtyBase),
      serialNumber: row.serialNumber ?? null,
      resolution: row.resolution,
      approvedAmountMinor: row.approvedAmountMinor.toString(),
      approvedAmountMajor: minorToDecimalString(row.approvedAmountMinor, baseDigits),
      eligibilityStatus: row.warrantyStatusAtClaim,
      claimStatus: row.claimStatus,
      supplierId: row.supplierId ?? null,
      supplierName: row.supplierId ? (supById.get(row.supplierId) ?? null) : null,
      supplierRmaStatus: resolveSupplierRmaStatus(row),
      reason: row.reason,
      notes: row.notes ?? null,
    }));

    return {
      claims: items,
      totalClaims: agg?.cnt ?? items.length,
      allClaimsCount: counts?.allCnt ?? items.length,
      openClaimsCount: counts?.openCnt ?? 0,
      settledClaimsCount: counts?.settledCnt ?? 0,
      rejectedClaimsCount: counts?.rejectedCnt ?? 0,
      filteredApprovedTotalMinor: agg?.approved ?? '0',
      filteredApprovedTotalMajor: minorToDecimalString(BigInt(agg?.approved ?? '0'), baseDigits),
      baseCurrency,
      baseDigits,
      limit,
      offset,
    };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}
