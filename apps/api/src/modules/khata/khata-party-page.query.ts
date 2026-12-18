import { and, eq, gt, inArray, ne, notInArray, sql } from 'drizzle-orm';
import { invoiceUnitSlices, salesInvoices, salesReceipts, type TezAccountTx } from '@tezaccount/db';
import { buildSearchTextTokenSql } from '../../infra/pagination.helper.js';
import { NOMINAL_CODES } from '../ledger/nominal-codes.js';

export interface KhataPartyPageOpts {
  organizationId: string;
  q: string;
  showZero: boolean;
  limit: number;
  offset: number;
}

export interface KhataPartyPage {
  ids: string[];
  balancesByPartyId: Map<string, bigint>;
  total: number;
  balanceMinor: bigint;
}

interface PageRow extends Record<string, unknown> {
  id: string;
  bal_text: string;
  total: string;
  balance_total: string;
}

interface TotalsRow extends Record<string, unknown> {
  total: string;
  balance_total: string;
}

/* Sort and zero-filter run here, before limit/offset. */
export async function queryKhataPartyPageTx(tx: TezAccountTx, opts: KhataPartyPageOpts): Promise<KhataPartyPage> {
  const search = buildSearchTextTokenSql(opts.q, 'c.search_text') ?? sql`TRUE`;
  const includeZero = opts.showZero || opts.q.length > 0;
  const zeroFilter = includeZero ? sql`TRUE` : sql`COALESCE(b.bal, 0) <> 0`;
  const filteredSql = sql`
    WITH bal AS (
      SELECT jl.party_id, SUM(jl.debit_base_minor - jl.credit_base_minor) AS bal
      FROM journal_lines jl
      INNER JOIN journal_entries je ON je.id = jl.journal_entry_id
      INNER JOIN accounts a ON a.id = jl.account_id
      WHERE jl.organization_id = ${opts.organizationId}
        AND je.organization_id = ${opts.organizationId}
        AND a.organization_id = ${opts.organizationId}
        AND jl.party_type = 'customer'
        AND jl.party_id IS NOT NULL
        AND a.code IN (${NOMINAL_CODES.DEBTORS}, ${NOMINAL_CODES.CUSTOMER_ADVANCE})
        AND je.status IN ('posted', 'reversed')
      GROUP BY jl.party_id
    ),
    filtered AS (
      SELECT c.id, c.account_number, COALESCE(b.bal, 0) AS bal
      FROM customers c
      LEFT JOIN bal b ON b.party_id = c.id
      WHERE c.organization_id = ${opts.organizationId} AND ${search} AND ${zeroFilter}
    )`;
  const pageRes = await tx.execute<PageRow>(sql`
      ${filteredSql}
      SELECT
        filtered.id,
        filtered.bal::text AS bal_text,
        COUNT(*) OVER()::text AS total,
        COALESCE(SUM(filtered.bal) OVER(), 0)::text AS balance_total
      FROM filtered
      ORDER BY filtered.bal DESC, filtered.account_number ASC, filtered.id ASC
      LIMIT ${opts.limit} OFFSET ${opts.offset}
  `);
  const balancesByPartyId = new Map<string, bigint>();

  for (const row of pageRes.rows) {
    balancesByPartyId.set(row.id, BigInt(row.bal_text));
  }

  const firstRow = pageRes.rows[0];

  if (firstRow) {
    return {
      ids: pageRes.rows.map((r) => r.id),
      balancesByPartyId,
      total: Number(firstRow.total),
      balanceMinor: BigInt(firstRow.balance_total),
    };
  }

  if (opts.offset === 0) {
    return { ids: [], balancesByPartyId, total: 0, balanceMinor: 0n };
  }

  const totalsRes = await tx.execute<TotalsRow>(sql`
      ${filteredSql}
      SELECT COUNT(*)::text AS total, COALESCE(SUM(bal), 0)::text AS balance_total FROM filtered
  `);
  const totals = totalsRes.rows[0];

  return {
    ids: [],
    balancesByPartyId,
    total: Number(totals?.total ?? 0),
    balanceMinor: BigInt(totals?.balance_total ?? '0'),
  };
}

export async function queryOpenUnitsByCustomerTx(
  tx: TezAccountTx,
  organizationId: string,
  customerIds?: string[]
): Promise<Map<string, Map<string, bigint>>> {
  const byCustomer = new Map<string, Map<string, bigint>>();

  if (customerIds && customerIds.length === 0) {
    return byCustomer;
  }

  const rows = await tx
    .select({
      customerId: salesInvoices.customerId,
      businessUnitId: invoiceUnitSlices.businessUnitId,
      remaining: sql<string>`COALESCE(SUM(${invoiceUnitSlices.remainingAmountMinor}), 0)::text`,
    })
    .from(invoiceUnitSlices)
    .innerJoin(salesInvoices, eq(invoiceUnitSlices.documentId, salesInvoices.id))
    .where(
      and(
        eq(invoiceUnitSlices.organizationId, organizationId),
        eq(invoiceUnitSlices.documentType, 'SI'),
        gt(invoiceUnitSlices.remainingAmountMinor, 0n),
        eq(salesInvoices.organizationId, organizationId),
        eq(salesInvoices.docType, 'SI'),
        inArray(salesInvoices.status, ['approved', 'partially_paid']),
        customerIds ? inArray(salesInvoices.customerId, customerIds) : undefined
      )
    )
    .groupBy(salesInvoices.customerId, invoiceUnitSlices.businessUnitId);

  for (const row of rows) {
    const unitMap = byCustomer.get(row.customerId) ?? new Map<string, bigint>();

    unitMap.set(row.businessUnitId, (unitMap.get(row.businessUnitId) ?? 0n) + BigInt(row.remaining));
    byCustomer.set(row.customerId, unitMap);
  }

  return byCustomer;
}

export async function queryCustomerLifetimeTotalsTx(tx: TezAccountTx, organizationId: string) {
  const [billedRows, collectedRows] = await Promise.all([
    tx
      .select({
        customerId: salesInvoices.customerId,
        total: sql<string>`COALESCE(SUM(${salesInvoices.totalMinor}), 0)::text`,
      })
      .from(salesInvoices)
      .where(and(
        eq(salesInvoices.organizationId, organizationId),
        eq(salesInvoices.docType, 'SI'),
        notInArray(salesInvoices.status, ['draft', 'voided'])
      ))
      .groupBy(salesInvoices.customerId),
    tx
      .select({
        customerId: salesReceipts.customerId,
        total: sql<string>`COALESCE(SUM(${salesReceipts.totalSettledMinor}), 0)::text`,
      })
      .from(salesReceipts)
      .where(and(eq(salesReceipts.organizationId, organizationId), ne(salesReceipts.status, 'voided')))
      .groupBy(salesReceipts.customerId),
  ]);

  return {
    billedByCust: new Map(billedRows.map((r) => [r.customerId, BigInt(r.total)])),
    collectedByCust: new Map(collectedRows.map((r) => [r.customerId, BigInt(r.total)])),
  };
}
