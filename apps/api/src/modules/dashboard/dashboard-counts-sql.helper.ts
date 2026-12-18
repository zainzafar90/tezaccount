import { and, eq, gt, inArray, ne, notInArray, sql } from 'drizzle-orm';
import {
  claims, invoiceUnitSlices, receiptUnitAllocations, salesInvoices, salesOrders, salesReceipts, type TezAccountTx,
} from '@tezaccount/db';
import { computeDivisionCashCollectedMap } from '../tranches/division-cash.helper.js';

export async function queryDashboardTodaySqlTx(tx: TezAccountTx, organizationId: string, today: string, branchId?: string) {
  const branchSql = branchId ? sql`AND branch_id = ${branchId}::uuid` : sql``;
  const res = await tx.execute(sql`
    SELECT
      (SELECT COUNT(*)::int FROM sales_invoices
        WHERE organization_id = ${organizationId} AND doc_type = 'SI'
          AND invoice_date = ${today} AND status IN ('approved', 'partially_paid', 'paid') ${branchSql}) AS sales_count,
      (SELECT COALESCE(SUM(total_minor), 0)::text FROM sales_invoices
        WHERE organization_id = ${organizationId} AND doc_type = 'SI'
          AND invoice_date = ${today} AND status IN ('approved', 'partially_paid', 'paid') ${branchSql}) AS sales_minor,
      (SELECT COUNT(DISTINCT customer_id)::int FROM sales_invoices
        WHERE organization_id = ${organizationId} AND doc_type = 'SI'
          AND status IN ('approved', 'partially_paid') AND balance_due_minor > 0
          AND due_date < ${today} ${branchSql}) AS overdue_customers,
      (SELECT COUNT(*)::int FROM approval_requests
        WHERE organization_id = ${organizationId} AND status = 'pending') AS approvals
  `);
  const row = res.rows[0] as
    | { sales_count: number; sales_minor: string; overdue_customers: number; approvals: number }
    | undefined;

  return {
    todaySalesCount: row?.sales_count ?? 0,
    todaySalesMinor: BigInt(row?.sales_minor ?? '0'),
    overdueCustomersCount: row?.overdue_customers ?? 0,
    pendingApprovalsCount: row?.approvals ?? 0,
  };
}

export async function queryDashboardUnitReceivablesSqlTx(tx: TezAccountTx, organizationId: string): Promise<Map<string, bigint>> {
  const rows = await tx
    .select({ businessUnitId: invoiceUnitSlices.businessUnitId, remaining: sql<string>`COALESCE(SUM(${invoiceUnitSlices.remainingAmountMinor}), 0)::text` })
    .from(invoiceUnitSlices)
    .innerJoin(salesInvoices, eq(invoiceUnitSlices.documentId, salesInvoices.id))
    .where(and(
      eq(invoiceUnitSlices.organizationId, organizationId),
      eq(invoiceUnitSlices.documentType, 'SI'),
      gt(invoiceUnitSlices.remainingAmountMinor, 0n),
      eq(salesInvoices.organizationId, organizationId),
      eq(salesInvoices.docType, 'SI'),
      inArray(salesInvoices.status, ['approved', 'partially_paid', 'paid'])
    ))
    .groupBy(invoiceUnitSlices.businessUnitId);

  return new Map(rows.map((r) => [r.businessUnitId, BigInt(r.remaining)]));
}

export async function queryDashboardCountsSqlTx(tx: TezAccountTx, organizationId: string, branchId?: string) {
  const [[orderRow], [claimRow]] = await Promise.all([
    tx.select({ cnt: sql<number>`COUNT(*)::int` }).from(salesOrders).where(and(eq(salesOrders.organizationId, organizationId), notInArray(salesOrders.status, ['completed', 'cancelled', 'rejected', 'review_rejected', 'customer_declined', 'pending_approval']), branchId ? eq(salesOrders.branchId, branchId) : undefined)),
    tx.select({ cnt: sql<number>`COUNT(*)::int` }).from(claims).where(and(eq(claims.organizationId, organizationId), notInArray(claims.claimStatus, ['settled', 'rejected']))),
  ]);

  return { openOrdersCount: orderRow?.cnt ?? 0, openClaimsCount: claimRow?.cnt ?? 0 };
}

export async function queryDashboardDivisionCashSqlTx(tx: TezAccountTx, organizationId: string): Promise<Map<string, bigint>> {
  const fastRes = await tx.execute(sql`
    SELECT a.business_unit_id,
           COALESCE(SUM(a.cash_amount_minor), 0)::text AS cash_minor,
           COUNT(*) FILTER (WHERE a.cash_amount_minor IS NULL)::int AS null_cnt
    FROM receipt_unit_allocations a
    INNER JOIN sales_receipts r ON r.id = a.settlement_id
    WHERE a.organization_id = ${organizationId}
      AND r.organization_id = ${organizationId}
      AND a.settlement_type = 'SR'
      AND r.status <> 'voided'
    GROUP BY a.business_unit_id
  `);
  const rows = fastRes.rows as Array<{ business_unit_id: string; cash_minor: string; null_cnt: number }>;

  if (rows.every((r) => r.null_cnt === 0)) {
    return new Map(rows.map((r) => [r.business_unit_id, BigInt(r.cash_minor)]));
  }

  /* Legacy fallback when historical allocations lack stored cash_amount_minor */
  const [rcpRows, allocRows] = await Promise.all([
    tx.select({ id: salesReceipts.id, status: salesReceipts.status, whtAmountMinor: salesReceipts.whtAmountMinor }).from(salesReceipts).where(and(eq(salesReceipts.organizationId, organizationId), ne(salesReceipts.status, 'voided'))),
    tx.select({ id: receiptUnitAllocations.id, settlementId: receiptUnitAllocations.settlementId, businessUnitId: receiptUnitAllocations.businessUnitId, allocatedAmountMinor: receiptUnitAllocations.allocatedAmountMinor, cashAmountMinor: receiptUnitAllocations.cashAmountMinor, createdAt: receiptUnitAllocations.createdAt }).from(receiptUnitAllocations).where(and(eq(receiptUnitAllocations.organizationId, organizationId), eq(receiptUnitAllocations.settlementType, 'SR'))),
  ]);

  return computeDivisionCashCollectedMap(rcpRows, allocRows);
}
