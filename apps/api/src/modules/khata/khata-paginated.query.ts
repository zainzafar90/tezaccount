import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { addDaysIso } from '@tezaccount/accounting-core';
import {
  businessUnits, claims, customers, interUnitClearingEntries, invoiceUnitSlices, organizations, products,
  receiptUnitAllocations, salesInvoiceLines, salesInvoices, salesReceipts, stockLots, withTenantTx, type TezAccountDb,
} from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { NotFoundError } from '../../infra/errors.js';
import { queryDashboardDivisionCashSqlTx } from '../dashboard/dashboard-counts-sql.helper.js';
import { queryPartyBalancesAsOfTx } from '../ledger/party-ledger.query.js';
import { mapCustomersForKhata, mapOpenByUnit } from './khata-customer-mapper.js';
import { queryKhataPartyPageTx, queryOpenUnitsByCustomerTx } from './khata-party-page.query.js';
import {
  buildKhataUnitSummaries, mapKhataOrg, queryKhataUnitPlByUnitTx, resolveKhataVisibilityTx, visibleClearings,
  type KhataActor,
} from './khata-unit-summary.js';

export async function getKhataOverviewSlim(
  db: TezAccountDb,
  organizationId: string,
  todayIso: string,
  opts: { limit?: number; offset?: number; q?: string; slim?: boolean; customerId?: string; showZero?: boolean },
  actor?: KhataActor
) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const offset = Math.max(opts.offset ?? 0, 0);
  const q = (opts.q ?? '').trim();
  const cutoff30 = addDaysIso(todayIso, 30);

  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const { hideCost, hideTokens } = await resolveKhataVisibilityTx(tx, organizationId, actor);
      const partyPage = await queryKhataPartyPageTx(tx, { organizationId, q, showZero: opts.showZero ?? false, limit, offset });

      const [
        [org], unitRows, pageCustomerRows, rawClearingRows, plByUnit,
        unitBilledOpen, cashByUnit, [rcpSum], [claimCnt], atRiskRes,
      ] = await Promise.all([
        tx.select().from(organizations).where(eq(organizations.id, organizationId)).limit(1),
        tx.select().from(businessUnits).where(eq(businessUnits.organizationId, organizationId)).orderBy(asc(businessUnits.priorityRank)),
        partyPage.ids.length > 0
          ? tx.select().from(customers).where(and(eq(customers.organizationId, organizationId), inArray(customers.id, partyPage.ids)))
          : Promise.resolve([]),
        tx.select().from(interUnitClearingEntries).where(eq(interUnitClearingEntries.organizationId, organizationId)),
        queryKhataUnitPlByUnitTx(tx, organizationId),
        tx
          .select({
            businessUnitId: invoiceUnitSlices.businessUnitId,
            billed: sql<string>`COALESCE(SUM(${invoiceUnitSlices.originalAmountMinor}), 0)::text`,
            open: sql<string>`COALESCE(SUM(${invoiceUnitSlices.remainingAmountMinor}), 0)::text`,
          })
          .from(invoiceUnitSlices)
          .innerJoin(salesInvoices, eq(invoiceUnitSlices.documentId, salesInvoices.id))
          .where(and(eq(invoiceUnitSlices.organizationId, organizationId), eq(invoiceUnitSlices.documentType, 'SI'), eq(salesInvoices.organizationId, organizationId), eq(salesInvoices.docType, 'SI'), inArray(salesInvoices.status, ['approved', 'partially_paid', 'paid'])))
          .groupBy(invoiceUnitSlices.businessUnitId),
        queryDashboardDivisionCashSqlTx(tx, organizationId),
        tx.select({ total: sql<string>`COALESCE(SUM(${salesReceipts.cashAmountMinor}), 0)::text` }).from(salesReceipts).where(and(eq(salesReceipts.organizationId, organizationId), sql`${salesReceipts.status} <> 'voided'`)),
        tx.select({ cnt: sql<number>`COUNT(*)::int` }).from(claims).where(and(eq(claims.organizationId, organizationId), sql`${claims.claimStatus} <> 'settled'`)),
        tx.execute(sql`
          SELECT COUNT(*)::int AS cnt FROM stock_lots l INNER JOIN warehouses w ON w.id = l.warehouse_id
          WHERE l.organization_id = ${organizationId} AND w.organization_id = ${organizationId}
            AND l.qty_remaining_base > 0 AND w.warehouse_type <> 'quarantine_claim'
            AND ((l.supplier_warranty_until IS NOT NULL AND l.supplier_warranty_until <= ${cutoff30}) OR (l.shelf_expiry_date IS NOT NULL AND l.shelf_expiry_date <= ${cutoff30}))
        `),
      ]);

      if (!org) {
        throw new NotFoundError(`Organization not found: ${organizationId}`);
      }

      const pageOrder = new Map(partyPage.ids.map((id, i) => [id, i]));
      const customerRows = [...pageCustomerRows].sort((a, b) => (pageOrder.get(a.id) ?? 0) - (pageOrder.get(b.id) ?? 0));
      const ledgerBalanceByPartyId = new Map(partyPage.balancesByPartyId);
      let effectiveCustomers = customerRows;

      if (opts.customerId && !customerRows.some((c) => c.id === opts.customerId)) {
        const [[extra], extraBalances] = await Promise.all([
          tx
            .select()
            .from(customers)
            .where(and(eq(customers.organizationId, organizationId), eq(customers.id, opts.customerId)))
            .limit(1),
          queryPartyBalancesAsOfTx(tx, organizationId, 'customer', undefined, [opts.customerId]),
        ]);

        if (extra) {
          effectiveCustomers = [extra, ...customerRows];
          ledgerBalanceByPartyId.set(extra.id, extraBalances.get(extra.id) ?? 0n);
        }
      }

      const custIds = effectiveCustomers.map((c) => c.id);
      let detailCustIds = custIds;

      if (opts.slim) {
        detailCustIds = opts.customerId && custIds.includes(opts.customerId) ? [opts.customerId] : [];
      }

      const summaryOnlyIds = opts.slim ? custIds.filter((id) => !detailCustIds.includes(id)) : [];
      const [invoiceRows, receiptRows, claimRows, openByUnitByCust] = await Promise.all([
        detailCustIds.length > 0
          ? tx.select().from(salesInvoices).where(and(eq(salesInvoices.organizationId, organizationId), inArray(salesInvoices.customerId, detailCustIds))).orderBy(asc(salesInvoices.invoiceDate), asc(salesInvoices.createdAt), asc(salesInvoices.id))
          : Promise.resolve([]),
        detailCustIds.length > 0
          ? tx.select().from(salesReceipts).where(and(eq(salesReceipts.organizationId, organizationId), inArray(salesReceipts.customerId, detailCustIds))).orderBy(desc(salesReceipts.createdAt))
          : Promise.resolve([]),
        detailCustIds.length > 0
          ? tx.select().from(claims).where(and(eq(claims.organizationId, organizationId), inArray(claims.customerId, detailCustIds))).orderBy(desc(claims.createdAt))
          : Promise.resolve([]),
        queryOpenUnitsByCustomerTx(tx, organizationId, summaryOnlyIds),
      ]);
      const invIds = invoiceRows.map((i) => i.id);
      const rcpIds = receiptRows.map((r) => r.id);
      const [invoiceLineRows, sliceRows, allocRows] = await Promise.all([
        invIds.length > 0 ? tx.select().from(salesInvoiceLines).where(and(eq(salesInvoiceLines.organizationId, organizationId), inArray(salesInvoiceLines.invoiceId, invIds))) : Promise.resolve([]),
        invIds.length > 0 ? tx.select().from(invoiceUnitSlices).where(and(eq(invoiceUnitSlices.organizationId, organizationId), eq(invoiceUnitSlices.documentType, 'SI'), inArray(invoiceUnitSlices.documentId, invIds))) : Promise.resolve([]),
        rcpIds.length > 0 ? tx.select().from(receiptUnitAllocations).where(and(eq(receiptUnitAllocations.organizationId, organizationId), eq(receiptUnitAllocations.settlementType, 'SR'), inArray(receiptUnitAllocations.settlementId, rcpIds))) : Promise.resolve([]),
      ]);
      const prodIds = [...new Set(invoiceLineRows.map((l) => l.productId))];
      const lotIds = [...new Set(invoiceLineRows.map((l) => l.lotId).filter((x): x is string => Boolean(x)))];
      const [productRows, lotRows] = await Promise.all([
        prodIds.length > 0 ? tx.select().from(products).where(and(eq(products.organizationId, organizationId), inArray(products.id, prodIds))) : Promise.resolve([]),
        lotIds.length > 0 ? tx.select({ id: stockLots.id, lotCode: stockLots.lotCode }).from(stockLots).where(and(eq(stockLots.organizationId, organizationId), inArray(stockLots.id, lotIds))) : Promise.resolve([]),
      ]);

      const clearingRows = visibleClearings(rawClearingRows, hideCost);
      const unitSummaries = buildKhataUnitSummaries({
        units: unitRows, clearings: clearingRows, plByUnit, cashByUnit, hideCost,
        billedByUnit: new Map(unitBilledOpen.map((r) => [r.businessUnitId, BigInt(r.billed)])),
        openByUnit: new Map(unitBilledOpen.map((r) => [r.businessUnitId, BigInt(r.open)])),
      });

      const mappedCustomers = mapCustomersForKhata({
        customers: effectiveCustomers, units: unitRows, invoices: invoiceRows, invoiceLines: invoiceLineRows,
        slices: sliceRows, receipts: receiptRows, allocations: allocRows, claims: claimRows,
        clearings: clearingRows, products: productRows, lots: lotRows, ledgerBalanceByPartyId,
      }).map((cust) => {
        const unitMap = openByUnitByCust.get(cust.id);

        if (!unitMap) {
          return cust;
        }

        return { ...cust, openByUnit: mapOpenByUnit(unitRows, unitMap) };
      });

      return {
        totalCustomers: partyPage.total,
        org: mapKhataOrg(org),
        today: todayIso,
        summary: {
          youWillGet: minorToNumber(partyPage.balanceMinor),
          cashCollected: minorToNumber(BigInt(rcpSum?.total ?? '0')),
          activeClaims: claimCnt?.cnt ?? 0,
          atRiskLots: (atRiskRes.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0,
        },
        businessUnits: unitSummaries,
        customers: hideTokens ? mappedCustomers.map((c) => ({ ...c, liveKhataToken: '' })) : mappedCustomers,
        products: [],
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}
