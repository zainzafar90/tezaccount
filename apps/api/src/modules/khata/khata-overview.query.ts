import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { evaluateLotDualClockRisk } from '@tezaccount/accounting-core';
import {
  businessUnits, claims, customers, interUnitClearingEntries, invoiceUnitSlices, organizations, products,
  receiptUnitAllocations, salesInvoiceLines, salesInvoices, salesReceipts, stockLots, warehouses,
  withTenantTx, type TezAccountDb,
} from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { NotFoundError } from '../../infra/errors.js';
import { queryDashboardDivisionCashSqlTx } from '../dashboard/dashboard-counts-sql.helper.js';
import { queryPartyBalancesAsOfTx } from '../ledger/party-ledger.query.js';
import { mapCustomersForKhata, mapOpenByUnit } from './khata-customer-mapper.js';
import { queryCustomerLifetimeTotalsTx, queryOpenUnitsByCustomerTx } from './khata-party-page.query.js';
import {
  buildKhataUnitSummaries, mapKhataOrg, queryKhataUnitPlByUnitTx, resolveKhataVisibilityTx, visibleClearings,
  type KhataActor,
} from './khata-unit-summary.js';

const MAX_LEGACY_OVERVIEW_ROWS = 500;

export async function getKhataOverview(
  db: TezAccountDb,
  organizationId: string,
  todayIso: string,
  actor?: KhataActor
) {
  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const { hideCost, hideTokens } = await resolveKhataVisibilityTx(tx, organizationId, actor);
      const [
        orgRows, unitRows, customerRows, invoiceRows, receiptRows, recentClaimRows,
        rawClearingRows, productRows, lotRows, whRows, plByUnit, ledgerBalanceByPartyId,
        unitBilledOpen, cashByUnit, [rcpSum], [claimCnt], openByUnitByCust, lifetimeTotals,
      ] = await Promise.all([
        tx.select().from(organizations).where(eq(organizations.id, organizationId)).limit(1),
        tx.select().from(businessUnits).where(eq(businessUnits.organizationId, organizationId)).orderBy(asc(businessUnits.priorityRank)),
        tx.select().from(customers).where(eq(customers.organizationId, organizationId)).orderBy(asc(customers.accountNumber)),
        tx.select().from(salesInvoices).where(eq(salesInvoices.organizationId, organizationId)).orderBy(desc(salesInvoices.createdAt)).limit(MAX_LEGACY_OVERVIEW_ROWS),
        tx.select().from(salesReceipts).where(eq(salesReceipts.organizationId, organizationId)).orderBy(desc(salesReceipts.createdAt)).limit(MAX_LEGACY_OVERVIEW_ROWS),
        tx.select().from(claims).where(eq(claims.organizationId, organizationId)).orderBy(desc(claims.createdAt)).limit(MAX_LEGACY_OVERVIEW_ROWS),
        tx.select().from(interUnitClearingEntries).where(eq(interUnitClearingEntries.organizationId, organizationId)),
        tx.select().from(products).where(eq(products.organizationId, organizationId)).orderBy(asc(products.code)),
        tx.select({
          id: stockLots.id, productId: stockLots.productId, warehouseId: stockLots.warehouseId,
          lotCode: stockLots.lotCode, serialNumber: stockLots.serialNumber, qtyRemainingBase: stockLots.qtyRemainingBase,
          supplierWarrantyUntil: stockLots.supplierWarrantyUntil, shelfExpiryDate: stockLots.shelfExpiryDate,
        }).from(stockLots).where(and(eq(stockLots.organizationId, organizationId), sql`${stockLots.qtyRemainingBase} > 0`)),
        tx.select({ id: warehouses.id, warehouseType: warehouses.warehouseType }).from(warehouses).where(eq(warehouses.organizationId, organizationId)),
        queryKhataUnitPlByUnitTx(tx, organizationId),
        queryPartyBalancesAsOfTx(tx, organizationId, 'customer'),
        tx
          .select({
            businessUnitId: invoiceUnitSlices.businessUnitId,
            billed: sql<string>`COALESCE(SUM(${invoiceUnitSlices.originalAmountMinor}), 0)::text`,
            open: sql<string>`COALESCE(SUM(${invoiceUnitSlices.remainingAmountMinor}), 0)::text`,
          })
          .from(invoiceUnitSlices)
          .innerJoin(salesInvoices, eq(invoiceUnitSlices.documentId, salesInvoices.id))
          .where(and(
            eq(invoiceUnitSlices.organizationId, organizationId),
            eq(invoiceUnitSlices.documentType, 'SI'),
            eq(salesInvoices.organizationId, organizationId),
            eq(salesInvoices.docType, 'SI'),
            inArray(salesInvoices.status, ['approved', 'partially_paid', 'paid'])
          ))
          .groupBy(invoiceUnitSlices.businessUnitId),
        queryDashboardDivisionCashSqlTx(tx, organizationId),
        tx.select({ total: sql<string>`COALESCE(SUM(${salesReceipts.cashAmountMinor}), 0)::text` }).from(salesReceipts).where(and(eq(salesReceipts.organizationId, organizationId), sql`${salesReceipts.status} <> 'voided'`)),
        tx.select({ cnt: sql<number>`COUNT(*)::int` }).from(claims).where(and(eq(claims.organizationId, organizationId), sql`${claims.claimStatus} <> 'settled'`)),
        queryOpenUnitsByCustomerTx(tx, organizationId),
        queryCustomerLifetimeTotalsTx(tx, organizationId),
      ]);

      const org = orgRows[0];

      if (!org) {
        throw new NotFoundError(`Organization not found: ${organizationId}`);
      }

      const invIds = invoiceRows.map((i) => i.id);
      const rcpIds = receiptRows.map((r) => r.id);
      const [invoiceLineRows, sliceRows, allocRows] = await Promise.all([
        invIds.length > 0 ? tx.select().from(salesInvoiceLines).where(and(eq(salesInvoiceLines.organizationId, organizationId), inArray(salesInvoiceLines.invoiceId, invIds))) : Promise.resolve([]),
        invIds.length > 0 ? tx.select().from(invoiceUnitSlices).where(and(eq(invoiceUnitSlices.organizationId, organizationId), eq(invoiceUnitSlices.documentType, 'SI'), inArray(invoiceUnitSlices.documentId, invIds))) : Promise.resolve([]),
        rcpIds.length > 0 ? tx.select().from(receiptUnitAllocations).where(and(eq(receiptUnitAllocations.organizationId, organizationId), eq(receiptUnitAllocations.settlementType, 'SR'), inArray(receiptUnitAllocations.settlementId, rcpIds))) : Promise.resolve([]),
      ]);
      const invLineIds = invoiceLineRows.map((l) => l.id);
      const activeLotIds = new Set(lotRows.map((l) => l.id));
      const missingLotIds = [...new Set(invoiceLineRows.map((l) => l.lotId).filter((id): id is string => id !== null && !activeLotIds.has(id)))];
      const [lineClaimRows, depletedLotRows] = await Promise.all([
        invLineIds.length > 0 ? tx.select().from(claims).where(and(eq(claims.organizationId, organizationId), inArray(claims.sourceInvoiceLineId, invLineIds))) : Promise.resolve([]),
        missingLotIds.length > 0 ? tx.select({ id: stockLots.id, lotCode: stockLots.lotCode }).from(stockLots).where(and(eq(stockLots.organizationId, organizationId), inArray(stockLots.id, missingLotIds))) : Promise.resolve([]),
      ]);
      const claimById = new Map(recentClaimRows.map((c) => [c.id, c]));

      for (const claim of lineClaimRows) {
        claimById.set(claim.id, claim);
      }

      const claimRows = [...claimById.values()];
      const mapperLots = [...lotRows, ...depletedLotRows];

      const clearingRows = visibleClearings(rawClearingRows, hideCost);
      const unitSummaries = buildKhataUnitSummaries({
        units: unitRows, clearings: clearingRows, plByUnit, cashByUnit, hideCost,
        billedByUnit: new Map(unitBilledOpen.map((r) => [r.businessUnitId, BigInt(r.billed)])),
        openByUnit: new Map(unitBilledOpen.map((r) => [r.businessUnitId, BigInt(r.open)])),
      });

      const mappedCustomers = mapCustomersForKhata({
        customers: customerRows, units: unitRows, invoices: invoiceRows, invoiceLines: invoiceLineRows,
        slices: sliceRows, receipts: receiptRows, allocations: allocRows, claims: claimRows,
        clearings: clearingRows, products: productRows, lots: mapperLots, ledgerBalanceByPartyId,
      }).map((cust) => ({
        ...cust,
        totalBilled: minorToNumber(lifetimeTotals.billedByCust.get(cust.id) ?? 0n),
        totalCollected: minorToNumber(lifetimeTotals.collectedByCust.get(cust.id) ?? 0n),
        openByUnit: mapOpenByUnit(unitRows, openByUnitByCust.get(cust.id) ?? new Map<string, bigint>()),
      }));

      const whTypeById = new Map(whRows.map((w) => [w.id, w.warehouseType]));
      const activeLotsByProd = new Map<string, typeof lotRows>();

      for (const lot of lotRows) {
        if (Number(lot.qtyRemainingBase) <= 0 || whTypeById.get(lot.warehouseId) === 'quarantine_claim') {
          continue;
        }

        const list = activeLotsByProd.get(lot.productId);

        if (list) {
          list.push(lot);
        } else {
          activeLotsByProd.set(lot.productId, [lot]);
        }
      }

      let atRiskLots = 0;
      const mappedProducts = productRows.map((product) => {
        const prodLots = (activeLotsByProd.get(product.id) ?? []).map((lot) => {
          const risk = evaluateLotDualClockRisk(todayIso, {
            qtyRemaining: Number(lot.qtyRemainingBase),
            warehouseType: whTypeById.get(lot.warehouseId),
            shelfExpiryDate: lot.shelfExpiryDate,
            supplierWarrantyUntil: lot.supplierWarrantyUntil,
          });

          if (risk.isAtRisk) {
            atRiskLots += 1;
          }

          return {
            id: lot.id, lotCode: lot.lotCode, serialNumber: lot.serialNumber, qtyRemaining: Number(lot.qtyRemainingBase),
            supplierWarrantyUntil: lot.supplierWarrantyUntil, shelfExpiryDate: lot.shelfExpiryDate,
            severity: risk.severity, daysRemaining: risk.minDaysRemaining,
          };
        });

        return {
          id: product.id, code: product.code, name: product.name,
          businessUnitId: product.defaultBusinessUnitId ?? '',
          salePrice: minorToNumber(product.salePriceMinor),
          purchaseCost: hideCost ? 0 : minorToNumber(product.purchaseCostMinor),
          stockOnHand: prodLots.reduce((sum, lot) => sum + lot.qtyRemaining, 0),
          warrantyCapPolicy: product.warrantyCapPolicy,
          defaultCustomerWarrantyDays: product.defaultCustomerWarrantyDays,
          defaultSupplierWarrantyDays: product.defaultSupplierWarrantyDays,
          lots: prodLots,
        };
      });

      const youWillGet = mappedCustomers.reduce((sum, cust) => sum + cust.openReceivable, 0);
      const cashCollected = minorToNumber(BigInt(rcpSum?.total ?? '0'));
      const activeClaims = claimCnt?.cnt ?? 0;

      return {
        org: mapKhataOrg(org),
        today: todayIso,
        summary: { youWillGet, cashCollected, activeClaims, atRiskLots },
        businessUnits: unitSummaries,
        customers: hideTokens ? mappedCustomers.map((c) => ({ ...c, liveKhataToken: '' })) : mappedCustomers,
        products: mappedProducts,
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}
