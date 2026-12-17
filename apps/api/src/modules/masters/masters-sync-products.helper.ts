import { and, asc, eq, gt, inArray, ne, sql, type SQL } from 'drizzle-orm';
import {
  inventoryCostLayers, productFamilies, products, stockLots, warehouses,
  type TezAccountTx,
} from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { currentRequestBranchId } from '../../infra/request-branch.js';
import { resolveTenantDefaultsTx } from '../../infra/tenant-context.js';
import { isCostHiddenForActorTx } from '../pdf/pdf-access.helper.js';
import type { MastersActorContext } from './masters-access.helper.js';

export interface SyncedProductLot {
  id: string;
  lotCode: string;
  serialNumber: string | null;
  qtyRemaining: number;
  supplierWarrantyUntil: string | null;
}

export interface ProductSyncParams {
  organizationId: string;
  cutoff: Date | undefined;
  cursorId: string | undefined;
  limit: number;
  serverTime: string;
  actor?: MastersActorContext;
}

function buildProductDeltaWhere(
  organizationId: string,
  cutoff: Date,
  mainWarehouseId: string,
  branchWarehouseId: string | undefined
): SQL {
  const branchClause = branchWarehouseId ? sql`AND icl.warehouse_id = ${branchWarehouseId}` : sql``;

  /* Union uses updated_at indexes directly */
  return sql`${products.id} IN (
    SELECT p_upd.id
    FROM products p_upd
    WHERE p_upd.organization_id = ${organizationId}
      AND p_upd.updated_at >= ${cutoff}
    UNION
    SELECT p_fam.id
    FROM products p_fam
    INNER JOIN product_families pf_upd
      ON pf_upd.organization_id = p_fam.organization_id
     AND pf_upd.id = p_fam.family_id
    WHERE pf_upd.organization_id = ${organizationId}
      AND pf_upd.updated_at >= ${cutoff}
    UNION
    SELECT icl.product_id
    FROM inventory_cost_layers icl
    WHERE icl.organization_id = ${organizationId}
      AND icl.updated_at >= ${cutoff}
      ${branchClause}
    UNION
    SELECT sl.product_id
    FROM stock_lots sl
    WHERE sl.organization_id = ${organizationId}
      AND sl.warehouse_id = ${mainWarehouseId}
      AND sl.updated_at >= ${cutoff}
  )`;
}

export async function syncProductsDeltaTx(tx: TezAccountTx, params: ProductSyncParams) {
  const { organizationId, cutoff, cursorId, limit, serverTime, actor } = params;
  const full = !cutoff;
  const hideCost = actor
    ? await isCostHiddenForActorTx(tx, organizationId, actor.actorId, actor.actorRole, actor.permissions, actor.hideCostAndMargin)
    : true;
  const defaults = await resolveTenantDefaultsTx(tx, organizationId);
  const branchWarehouseId = currentRequestBranchId() ? defaults.mainWarehouseId : undefined;
  const clauses: SQL[] = [eq(products.organizationId, organizationId)];

  if (full) {
    clauses.push(eq(products.status, 'active'));
  } else {
    clauses.push(buildProductDeltaWhere(organizationId, cutoff, defaults.mainWarehouseId, branchWarehouseId));
  }

  if (cursorId) {
    clauses.push(gt(products.id, cursorId));
  }

  const rows = await tx
    .select({ product: products, familyName: productFamilies.name })
    .from(products)
    .leftJoin(productFamilies, and(eq(productFamilies.organizationId, organizationId), eq(productFamilies.id, products.familyId)))
    .where(and(...clauses))
    .orderBy(asc(products.id))
    .limit(limit + 1);
  const hasMore = rows.length > limit;
  const sliced = hasMore ? rows.slice(0, limit) : rows;
  const prodIds = sliced.map((r) => r.product.id);
  const [stockAgg, lotRows] = prodIds.length > 0
    ? await Promise.all([
        tx
          .select({ productId: inventoryCostLayers.productId, qty: sql<string>`COALESCE(SUM(${inventoryCostLayers.qtyRemainingBase}), 0)` })
          .from(inventoryCostLayers)
          .innerJoin(warehouses, eq(warehouses.id, inventoryCostLayers.warehouseId))
          .where(and(
            eq(inventoryCostLayers.organizationId, organizationId),
            inArray(inventoryCostLayers.productId, prodIds),
            sql`${inventoryCostLayers.qtyRemainingBase} > 0`,
            ne(warehouses.warehouseType, 'quarantine_claim'),
            branchWarehouseId ? eq(inventoryCostLayers.warehouseId, branchWarehouseId) : undefined
          ))
          .groupBy(inventoryCostLayers.productId),
        tx
          .select({
            id: stockLots.id,
            productId: stockLots.productId,
            lotCode: stockLots.lotCode,
            serialNumber: stockLots.serialNumber,
            qtyRemainingBase: stockLots.qtyRemainingBase,
            supplierWarrantyUntil: stockLots.supplierWarrantyUntil,
          })
          .from(stockLots)
          .where(and(
            eq(stockLots.organizationId, organizationId),
            eq(stockLots.warehouseId, defaults.mainWarehouseId),
            inArray(stockLots.productId, prodIds),
            sql`${stockLots.qtyRemainingBase} > 0`
          ))
          .orderBy(asc(stockLots.id)),
      ])
    : [[], []];
  const stockByProd = new Map(stockAgg.map((r) => [r.productId, Number(r.qty)]));
  const lotsByProd = new Map<string, SyncedProductLot[]>();

  for (const lot of lotRows) {
    const list = lotsByProd.get(lot.productId) ?? [];

    list.push({
      id: lot.id,
      lotCode: lot.lotCode,
      serialNumber: lot.serialNumber,
      qtyRemaining: Number(lot.qtyRemainingBase),
      supplierWarrantyUntil: lot.supplierWarrantyUntil,
    });
    lotsByProd.set(lot.productId, list);
  }

  const items = sliced.map(({ product: p, familyName }) => ({
    id: p.id,
    code: p.code,
    sku: p.sku,
    barcode: p.barcode,
    name: p.name,
    productType: p.productType,
    categoryId: p.categoryId,
    familyId: p.familyId,
    familyName,
    optionValues: p.optionValues,
    defaultBusinessUnitId: p.defaultBusinessUnitId,
    salePrice: minorToNumber(p.salePriceMinor),
    salePriceMinor: p.salePriceMinor.toString(),
    itemDiscountBps: p.itemDiscountBps,
    purchaseCost: hideCost ? 0 : minorToNumber(p.purchaseCostMinor),
    lowStockThreshold: p.lowStockThreshold,
    stockOnHand: stockByProd.get(p.id) ?? 0,
    lots: lotsByProd.get(p.id) ?? [],
    status: p.status,
  }));
  const last = items[items.length - 1];

  return {
    type: 'products' as const,
    serverTime,
    full,
    hasMore,
    nextCursorId: hasMore && last ? last.id : null,
    items,
  };
}
