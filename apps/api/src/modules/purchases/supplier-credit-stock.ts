import { and, eq, inArray } from 'drizzle-orm';
import {
  costLayerConsumptions, goodsReceiptLines, inventoryCostLayers, products, purchaseBillAllocations,
  receiptUnitAllocations, stockLots, type TezAccountTx,
} from '@tezaccount/db';
import { minorToNumber, mulQtyMinor, toMinor } from '@tezaccount/shared';
import { StateConflictError } from '../../infra/errors.js';
import { landedCostLayersTx } from '../inventory/landed-cost-availability.js';

async function supplierBillStockTx(tx: TezAccountTx, billId: string) {
  const direct = await tx.select().from(inventoryCostLayers)
    .where(and(eq(inventoryCostLayers.sourceType, 'VI'), eq(inventoryCostLayers.sourceId, billId)));

  if (direct.length) {
    return direct.map(row => ({
      productId: row.productId, lotId: row.lotId, qtyInBase: row.qtyInBase, unitCostMinor: row.unitCostMinor,
      lineMinor: mulQtyMinor(Number(row.qtyInBase), row.unitCostMinor),
    }));
  }

  return tx.select({
    productId: inventoryCostLayers.productId, lotId: goodsReceiptLines.lotId, qtyInBase: purchaseBillAllocations.qtyBase,
    unitCostMinor: inventoryCostLayers.unitCostMinor, lineMinor: purchaseBillAllocations.amountMinor,
  }).from(purchaseBillAllocations)
    .innerJoin(goodsReceiptLines, eq(goodsReceiptLines.id, purchaseBillAllocations.receiptLineId))
    .innerJoin(inventoryCostLayers, and(eq(inventoryCostLayers.lotId, goodsReceiptLines.lotId),
      eq(inventoryCostLayers.sourceType, 'GRN'), eq(inventoryCostLayers.sourceId, goodsReceiptLines.receiptId)))
    .where(eq(purchaseBillAllocations.billId, billId));
}

function supplierCreditStockTx(tx: TezAccountTx, organizationId: string, creditId: string) {
  return tx.select({
    productId: inventoryCostLayers.productId, lotId: inventoryCostLayers.lotId, qtyInBase: costLayerConsumptions.qtyConsumedBase,
    unitCostMinor: costLayerConsumptions.unitTotalCostMinor, lineMinor: costLayerConsumptions.totalCostMinor,
  }).from(costLayerConsumptions)
    .leftJoin(inventoryCostLayers, and(eq(inventoryCostLayers.organizationId, organizationId), eq(inventoryCostLayers.id, costLayerConsumptions.costLayerId)))
    .where(and(eq(costLayerConsumptions.organizationId, organizationId), eq(costLayerConsumptions.consumerType, 'VC'), eq(costLayerConsumptions.consumerId, creditId)));
}

export async function supplierDocumentStockLinesTx(tx: TezAccountTx, organizationId: string, doc: { id: string; docType: string }) {
  const isVc = doc.docType === 'VC';
  const rows = isVc ? await supplierCreditStockTx(tx, organizationId, doc.id) : await supplierBillStockTx(tx, doc.id);
  const prodIds = [...new Set(rows.flatMap((row) => (row.productId ? [row.productId] : [])))];
  const lotIds = [...new Set(rows.flatMap((row) => (row.lotId ? [row.lotId] : [])))];
  const [prodRows, lotRows] = await Promise.all([
    prodIds.length > 0 ? tx.select({ id: products.id, code: products.code, name: products.name }).from(products).where(and(eq(products.organizationId, organizationId), inArray(products.id, prodIds))) : Promise.resolve([]),
    lotIds.length > 0 ? tx.select({ id: stockLots.id, lotCode: stockLots.lotCode, shelfExpiryDate: stockLots.shelfExpiryDate, supplierWarrantyUntil: stockLots.supplierWarrantyUntil }).from(stockLots).where(and(eq(stockLots.organizationId, organizationId), inArray(stockLots.id, lotIds))) : Promise.resolve([]),
  ]);
  const prodById = new Map(prodRows.map((p) => [p.id, p]));
  const lotById = new Map(lotRows.map((l) => [l.id, l]));

  return rows.map((row) => {
    const prod = row.productId ? prodById.get(row.productId) : undefined;
    const lot = row.lotId ? lotById.get(row.lotId) : undefined;

    return {
      productCode: prod?.code ?? '', productName: prod?.name ?? (isVc ? 'Returned Inventory Item' : 'Inventory Item'),
      lotCode: lot?.lotCode ?? '', qty: Number(row.qtyInBase), unitCost: minorToNumber(row.unitCostMinor),
      lineTotal: minorToNumber(row.lineMinor ?? 0n), shelfExpiryDate: lot?.shelfExpiryDate ?? null,
      supplierWarrantyUntil: lot?.supplierWarrantyUntil ?? null,
    };
  });
}

export async function returnableLotsTx(tx: TezAccountTx, billId: string, productId: string) {
  const rows = await supplierBillStockTx(tx, billId);
  const remaining = new Map<string, bigint>();

  for (const row of rows) {
    if (row.productId === productId && row.lotId) {
      remaining.set(row.lotId, (remaining.get(row.lotId) ?? 0n) + toMinor(row.qtyInBase, 4));
    }
  }

  const credits = tx.select({ id: receiptUnitAllocations.settlementId }).from(receiptUnitAllocations)
    .where(and(eq(receiptUnitAllocations.documentId, billId), eq(receiptUnitAllocations.settlementType, 'VC')));
  const returned = await tx.select({ lotId: inventoryCostLayers.lotId, qty: costLayerConsumptions.qtyConsumedBase })
    .from(costLayerConsumptions)
    .innerJoin(inventoryCostLayers, eq(inventoryCostLayers.id, costLayerConsumptions.costLayerId))
    .where(and(eq(costLayerConsumptions.consumerType, 'VC'), inArray(costLayerConsumptions.consumerId, credits),
      eq(inventoryCostLayers.productId, productId)));

  for (const { lotId, qty } of returned) {
    if (lotId) {
      remaining.set(lotId, (remaining.get(lotId) ?? 0n) - toMinor(qty, 4));
    }
  }

  return remaining;
}

export async function requireSupplierCostTx(tx: TezAccountTx, layerIds: string[]) {
  const charged = await landedCostLayersTx(tx, layerIds);

  if (charged.size) {
    throw new StateConflictError(
      'Stock includes Landed Costs. Separate freight from the Supplier Credit before posting.',
      'SUPPLIER_CREDIT_LANDED_COST'
    );
  }
}
