import { and, asc, desc, eq } from 'drizzle-orm';
import { evaluateLotDualClockRisk } from '@tezaccount/accounting-core';
import {
  businessUnits, claims, customers, interUnitClearingEntries, invoiceUnitSlices, organizations, products,
  receiptUnitAllocations, salesInvoiceLines, salesInvoices, salesReceipts, stockLots, warehouses,
  withTenantTx, type TezAccountDb,
} from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { NotFoundError } from '../../infra/errors.js';
import { queryPartyBalancesAsOfTx } from '../ledger/party-ledger.query.js';
import { computeDivisionCashCollectedMap } from '../tranches/division-cash.helper.js';
import { mapCustomersForKhata } from './khata-customer-mapper.js';
import {
  buildKhataUnitSummaries, mapKhataOrg, queryKhataUnitPlByUnitTx, resolveKhataVisibilityTx, visibleClearings,
  type KhataActor,
} from './khata-unit-summary.js';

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
        orgRows, unitRows, customerRows, invoiceRows, invoiceLineRows, sliceRows,
        receiptRows, allocRows, claimRows, rawClearingRows, productRows, lotRows,
        whRows, plByUnit, ledgerBalanceByPartyId,
      ] = await Promise.all([
        tx.select().from(organizations).where(eq(organizations.id, organizationId)).limit(1),
        tx.select().from(businessUnits).where(eq(businessUnits.organizationId, organizationId)).orderBy(asc(businessUnits.priorityRank)),
        tx.select().from(customers).where(eq(customers.organizationId, organizationId)).orderBy(asc(customers.accountNumber)),
        tx.select().from(salesInvoices).where(eq(salesInvoices.organizationId, organizationId)).orderBy(desc(salesInvoices.createdAt)),
        tx.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.organizationId, organizationId)),
        tx.select().from(invoiceUnitSlices).where(and(eq(invoiceUnitSlices.organizationId, organizationId), eq(invoiceUnitSlices.documentType, 'SI'))),
        tx.select().from(salesReceipts).where(eq(salesReceipts.organizationId, organizationId)).orderBy(desc(salesReceipts.createdAt)),
        tx.select().from(receiptUnitAllocations).where(and(eq(receiptUnitAllocations.organizationId, organizationId), eq(receiptUnitAllocations.settlementType, 'SR'))),
        tx.select().from(claims).where(eq(claims.organizationId, organizationId)).orderBy(desc(claims.createdAt)),
        tx.select().from(interUnitClearingEntries).where(eq(interUnitClearingEntries.organizationId, organizationId)),
        tx.select().from(products).where(eq(products.organizationId, organizationId)).orderBy(asc(products.code)),
        tx.select({
          id: stockLots.id, productId: stockLots.productId, warehouseId: stockLots.warehouseId,
          lotCode: stockLots.lotCode, serialNumber: stockLots.serialNumber, qtyRemainingBase: stockLots.qtyRemainingBase,
          supplierWarrantyUntil: stockLots.supplierWarrantyUntil, shelfExpiryDate: stockLots.shelfExpiryDate,
        }).from(stockLots).where(eq(stockLots.organizationId, organizationId)),
        tx.select({ id: warehouses.id, warehouseType: warehouses.warehouseType }).from(warehouses).where(eq(warehouses.organizationId, organizationId)),
        queryKhataUnitPlByUnitTx(tx, organizationId),
        queryPartyBalancesAsOfTx(tx, organizationId, 'customer'),
      ]);

      const org = orgRows[0];

      if (!org) {
        throw new NotFoundError(`Organization not found: ${organizationId}`);
      }

      const clearingRows = visibleClearings(rawClearingRows, hideCost);
      const activeInvIds = new Set(invoiceRows.filter((i) => i.docType === 'SI' && i.status !== 'voided' && i.status !== 'draft').map((i) => i.id));
      const cashByUnit = computeDivisionCashCollectedMap(receiptRows, allocRows);
      const billedByUnit = new Map<string, bigint>();
      const openByUnit = new Map<string, bigint>();

      for (const s of sliceRows) {
        if (!activeInvIds.has(s.documentId)) {
          continue;
        }

        billedByUnit.set(s.businessUnitId, (billedByUnit.get(s.businessUnitId) ?? 0n) + s.originalAmountMinor);
        openByUnit.set(s.businessUnitId, (openByUnit.get(s.businessUnitId) ?? 0n) + s.remainingAmountMinor);
      }

      const unitSummaries = buildKhataUnitSummaries({
        units: unitRows, clearings: clearingRows, plByUnit, billedByUnit, openByUnit, cashByUnit, hideCost,
      });

      const mappedCustomers = mapCustomersForKhata({
        customers: customerRows, units: unitRows, invoices: invoiceRows, invoiceLines: invoiceLineRows,
        slices: sliceRows, receipts: receiptRows, allocations: allocRows, claims: claimRows,
        clearings: clearingRows, products: productRows, lots: lotRows, ledgerBalanceByPartyId,
      });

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
      const cashCollected = receiptRows.filter((rec) => rec.status !== 'voided').reduce((sum, rec) => sum + minorToNumber(rec.cashAmountMinor), 0);
      const activeClaims = claimRows.filter((c) => c.claimStatus !== 'settled').length;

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
