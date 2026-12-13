import { and, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import { claims, customers, products, salesInvoices, withTenantTx, type TezAccountDb } from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { escapeLikeToken } from '../../infra/pagination.helper.js';
import { resolveOrgBaseCurrencyTx } from '../fx/fx-context.helper.js';
import { claimListBucket, claimStatusesInBucket, type ClaimListBucket, type ClaimListFilter } from './claim-list-bucket.js';
import { resolveSupplierRmaStatus } from './supplier-rma-status.js';

export interface ClaimListOptions {
  status: ClaimListFilter;
  q?: string;
  customerId?: string;
  limit: number;
  offset: number;
}

interface ClaimListRow {
  id: string;
  claimNumber: string;
  claimDate: string;
  claimStatus: string;
  resolution: string;
  qtyBase: string;
  approvedAmountMinor: bigint;
  quarantineLotId: string | null;
  supplierRmaOutcome: string | null;
  createdAt: Date;
  customerId: string | null;
  customerName: string | null;
  customerAccountNo: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  productId: string;
  productName: string;
  productCode: string;
}

function joinsFor(organizationId: string) {
  return {
    product: and(eq(products.id, claims.productId), eq(products.organizationId, organizationId)),
    customer: and(eq(customers.id, claims.customerId), eq(customers.organizationId, organizationId)),
    invoice: and(eq(salesInvoices.id, claims.sourceInvoiceId), eq(salesInvoices.organizationId, organizationId)),
  };
}

function claimSearchSql(q: string): SQL | undefined {
  const needle = q.trim().toLowerCase();

  if (!needle) {
    return undefined;
  }

  const esc = `%${escapeLikeToken(needle)}%`;

  return or(
    sql`LOWER(${claims.claimNumber}) LIKE ${esc} ESCAPE '\\'`,
    sql`LOWER(COALESCE(${customers.businessName}, '')) LIKE ${esc} ESCAPE '\\'`,
    sql`LOWER(COALESCE(${customers.accountNumber}, '')) LIKE ${esc} ESCAPE '\\'`,
    sql`LOWER(COALESCE(${salesInvoices.invoiceNumber}, '')) LIKE ${esc} ESCAPE '\\'`,
    sql`LOWER(${products.name}) LIKE ${esc} ESCAPE '\\'`,
    sql`LOWER(${products.code}) LIKE ${esc} ESCAPE '\\'`
  );
}

function bucketCount(bucket: ClaimListBucket) {
  return sql<number>`COUNT(*) FILTER (WHERE ${inArray(claims.claimStatus, claimStatusesInBucket(bucket))})::int`;
}

function toClaimListItem(row: ClaimListRow, baseDigits: number) {
  return {
    id: row.id,
    claimNumber: row.claimNumber,
    claimDate: row.claimDate,
    status: row.claimStatus,
    bucket: claimListBucket(row.claimStatus),
    resolution: row.resolution,
    qty: Number(row.qtyBase),
    approvedAmount: minorToNumber(row.approvedAmountMinor, baseDigits),
    approvedAmountMinor: row.approvedAmountMinor.toString(),
    customer: row.customerId ? { id: row.customerId, name: row.customerName ?? '', accountNo: row.customerAccountNo ?? '' } : null,
    invoice: row.invoiceId ? { id: row.invoiceId, number: row.invoiceNumber ?? '' } : null,
    product: { id: row.productId, name: row.productName, code: row.productCode },
    supplierRma: { exists: row.quarantineLotId !== null, status: resolveSupplierRmaStatus(row) },
    createdAt: row.createdAt.toISOString(),
  };
}

export type ClaimListItem = ReturnType<typeof toClaimListItem>;

export async function listCustomerClaims(db: TezAccountDb, organizationId: string, opts: ClaimListOptions) {
  const joins = joinsFor(organizationId);
  const scope = and(
    eq(claims.organizationId, organizationId),
    eq(claims.direction, 'customer_claim'),
    opts.customerId ? eq(claims.customerId, opts.customerId) : undefined,
    claimSearchSql(opts.q ?? '')
  );
  const statusClause = opts.status === 'all' ? undefined : inArray(claims.claimStatus, claimStatusesInBucket(opts.status));

  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const { baseDigits } = await resolveOrgBaseCurrencyTx(tx, organizationId);
      const rows = await tx
        .select({
          id: claims.id, claimNumber: claims.claimNumber, claimDate: claims.claimDate, claimStatus: claims.claimStatus,
          resolution: claims.resolution, qtyBase: claims.qtyBase, approvedAmountMinor: claims.approvedAmountMinor,
          quarantineLotId: claims.quarantineLotId, supplierRmaOutcome: claims.supplierRmaOutcome, createdAt: claims.createdAt,
          customerId: customers.id, customerName: customers.businessName, customerAccountNo: customers.accountNumber,
          invoiceId: salesInvoices.id, invoiceNumber: salesInvoices.invoiceNumber,
          productId: products.id, productName: products.name, productCode: products.code,
        })
        .from(claims)
        .innerJoin(products, joins.product)
        .leftJoin(customers, joins.customer)
        .leftJoin(salesInvoices, joins.invoice)
        .where(and(scope, statusClause))
        .orderBy(desc(claims.claimDate), desc(claims.createdAt), desc(claims.id))
        .limit(opts.limit)
        .offset(opts.offset);
      const [counts] = await tx
        .select({ all: sql<number>`COUNT(*)::int`, open: bucketCount('open'), settled: bucketCount('settled'), rejected: bucketCount('rejected') })
        .from(claims)
        .innerJoin(products, joins.product)
        .leftJoin(customers, joins.customer)
        .leftJoin(salesInvoices, joins.invoice)
        .where(scope);
      const bucketCounts = { all: counts?.all ?? 0, open: counts?.open ?? 0, settled: counts?.settled ?? 0, rejected: counts?.rejected ?? 0 };

      return {
        claims: rows.map((row) => toClaimListItem(row, baseDigits)),
        total: opts.status === 'all' ? bucketCounts.all : bucketCounts[opts.status],
        counts: bucketCounts,
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}
