import { and, asc, eq, gte, gt, inArray, ne, sql, type SQL } from 'drizzle-orm';
import {
  customers, inventoryCostLayers, productFamilies, products, suppliers, warehouses,
  withTenantTx, type TezAccountDb,
} from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { currentRequestBranchId } from '../../infra/request-branch.js';
import { resolveTenantDefaultsTx } from '../../infra/tenant-context.js';
import { isCostHiddenForActorTx } from '../pdf/pdf-access.helper.js';
import { assertMastersSearchAccess, type MastersActorContext } from './masters-access.helper.js';

export interface MastersSyncInput {
  type: 'products' | 'customers' | 'suppliers';
  updatedAfter?: string;
  cursorId?: string;
  limit?: number;
}

const OVERLAP_MS = 5_000;
const MAX_SYNC_LIMIT = 1_000;

function parseCutoff(updatedAfter?: string): Date | undefined {
  if (!updatedAfter) {
    return undefined;
  }

  const parsed = Date.parse(updatedAfter);

  return Number.isNaN(parsed) ? undefined : new Date(Math.max(0, parsed - OVERLAP_MS));
}

function partyClauses(
  table: typeof customers | typeof suppliers,
  organizationId: string,
  cutoff: Date | undefined,
  cursorId: string | undefined
): SQL[] {
  const clauses: SQL[] = [
    eq(table.organizationId, organizationId),
    cutoff ? gte(table.updatedAt, cutoff) : eq(table.status, 'active'),
  ];

  if (cursorId) {
    clauses.push(gt(table.id, cursorId));
  }

  return clauses;
}

function pageResult<T extends { id: string }>(
  type: MastersSyncInput['type'], serverTime: string, full: boolean, rows: T[], limit: number
) {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];

  return { type, serverTime, full, hasMore, nextCursorId: hasMore && last ? last.id : null, items };
}

export async function syncMastersDelta(
  db: TezAccountDb, organizationId: string, input: MastersSyncInput, actor?: MastersActorContext
) {
  assertMastersSearchAccess(actor, input.type);

  const limit = Math.min(Math.max(input.limit ?? 500, 1), MAX_SYNC_LIMIT);
  const cutoff = parseCutoff(input.updatedAfter);
  const full = !cutoff;

  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const [clockRow] = await tx.select({ now: sql<string>`clock_timestamp()::timestamptz::text` }).from(sql`(SELECT 1) AS _t`);
      const serverTime = new Date(clockRow?.now ?? Date.now()).toISOString();

      if (input.type === 'customers') {
        const rows = await tx.select().from(customers)
          .where(and(...partyClauses(customers, organizationId, cutoff, input.cursorId)))
          .orderBy(asc(customers.id)).limit(limit + 1);

        return pageResult('customers', serverTime, full, rows.map((c) => ({
          id: c.id, accountNumber: c.accountNumber, businessName: c.businessName, phone: c.phone ?? '',
          termDays: c.termDays, creditLimit: minorToNumber(c.creditLimitMinor),
          creditLimitMinor: c.creditLimitMinor.toString(), defaultDiscountPct: c.defaultDiscountBps / 100, status: c.status,
        })), limit);
      }

      if (input.type === 'suppliers') {
        const rows = await tx.select().from(suppliers)
          .where(and(...partyClauses(suppliers, organizationId, cutoff, input.cursorId)))
          .orderBy(asc(suppliers.id)).limit(limit + 1);

        return pageResult('suppliers', serverTime, full, rows.map((s) => ({
          id: s.id, accountNumber: s.accountNumber, businessName: s.businessName,
          phone: s.phone ?? '', termDays: s.termDays, status: s.status,
        })), limit);
      }

      const hideCost = actor
        ? await isCostHiddenForActorTx(tx, organizationId, actor.actorId, actor.actorRole, actor.permissions, actor.hideCostAndMargin)
        : true;
      const defaults = await resolveTenantDefaultsTx(tx, organizationId);
      const branchWarehouseId = currentRequestBranchId() ? defaults.mainWarehouseId : undefined;
      const clauses: SQL[] = [eq(products.organizationId, organizationId)];

      if (full) {
        clauses.push(eq(products.status, 'active'));
      } else {
        clauses.push(sql`(
          ${products.updatedAt} >= ${cutoff}
          OR ${productFamilies.updatedAt} >= ${cutoff}
          OR EXISTS (
            SELECT 1 FROM inventory_cost_layers icl
            WHERE icl.organization_id = ${organizationId}
              AND icl.product_id = ${products.id}
              AND icl.updated_at >= ${cutoff}
              ${branchWarehouseId ? sql`AND icl.warehouse_id = ${branchWarehouseId}` : sql``}
          )
        )`);
      }

      if (input.cursorId) {
        clauses.push(gt(products.id, input.cursorId));
      }

      const rows = await tx
        .select({ product: products, familyName: productFamilies.name }).from(products)
        .leftJoin(productFamilies, and(eq(productFamilies.organizationId, organizationId), eq(productFamilies.id, products.familyId)))
        .where(and(...clauses)).orderBy(asc(products.id)).limit(limit + 1);
      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      const prodIds = sliced.map((r) => r.product.id);
      const stockAgg = prodIds.length > 0
        ? await tx
            .select({ productId: inventoryCostLayers.productId, qty: sql<string>`COALESCE(SUM(${inventoryCostLayers.qtyRemainingBase}), 0)` })
            .from(inventoryCostLayers).innerJoin(warehouses, eq(warehouses.id, inventoryCostLayers.warehouseId))
            .where(and(
              eq(inventoryCostLayers.organizationId, organizationId), inArray(inventoryCostLayers.productId, prodIds),
              sql`${inventoryCostLayers.qtyRemainingBase} > 0`, ne(warehouses.warehouseType, 'quarantine_claim'),
              branchWarehouseId ? eq(inventoryCostLayers.warehouseId, branchWarehouseId) : undefined
            )).groupBy(inventoryCostLayers.productId)
        : [];
      const stockByProd = new Map(stockAgg.map((r) => [r.productId, Number(r.qty)]));
      const items = sliced.map(({ product: p, familyName }) => ({
        id: p.id, code: p.code, sku: p.sku, barcode: p.barcode, name: p.name, productType: p.productType,
        categoryId: p.categoryId, familyId: p.familyId, familyName, optionValues: p.optionValues,
        defaultBusinessUnitId: p.defaultBusinessUnitId, salePrice: minorToNumber(p.salePriceMinor),
        salePriceMinor: p.salePriceMinor.toString(), itemDiscountBps: p.itemDiscountBps,
        purchaseCost: hideCost ? 0 : minorToNumber(p.purchaseCostMinor), lowStockThreshold: p.lowStockThreshold,
        stockOnHand: stockByProd.get(p.id) ?? 0, lots: [], status: p.status,
      }));
      const last = items[items.length - 1];

      return { type: 'products' as const, serverTime, full, hasMore, nextCursorId: hasMore && last ? last.id : null, items };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}
