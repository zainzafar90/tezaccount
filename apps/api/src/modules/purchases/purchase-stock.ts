import { and, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  goodsReceiptLines, inventoryCostLayers, journalEntries, products, stockLots, supplierBills, type TezAccountTx,
} from '@tezaccount/db';
import { DomainError, StateConflictError } from '../../infra/errors.js';
import { laterStockMovementsTx } from '../inventory/stock-restoration.js';
import type { PreparedBillLotLine } from './supplier-bill-helpers.js';

async function requireAvailableSerialsTx(tx: TezAccountTx, lotIds: string[], receivedDate: string) {
  if (!lotIds.length) {
    return;
  }

  const incoming = alias(stockLots, 'incoming');
  const reversal = alias(journalEntries, 'intake_reversal');
  const layer = inventoryCostLayers;
  const prior = await tx.select({ id: layer.id, voidDate: reversal.entryDate }).from(stockLots)
    .innerJoin(incoming, and(
      eq(stockLots.organizationId, incoming.organizationId),
      sql`lower(btrim(${stockLots.serialNumber})) = lower(btrim(${incoming.serialNumber}))`
    ))
    .innerJoin(layer, eq(layer.lotId, stockLots.id))
    .leftJoin(supplierBills, and(eq(layer.sourceType, 'VI'), eq(layer.sourceId, supplierBills.id)))
    .leftJoin(goodsReceiptLines, eq(goodsReceiptLines.lotId, stockLots.id))
    .leftJoin(journalEntries, eq(journalEntries.id, goodsReceiptLines.journalEntryId))
    .leftJoin(reversal, eq(reversal.id, sql`coalesce(${supplierBills.voidedByJournalId}, ${journalEntries.reversedByEntryId})`))
    .where(and(inArray(incoming.id, lotIds), eq(stockLots.qtyRemainingBase, '0')));
  const later = await laterStockMovementsTx(tx, prior.map(row => row.id), receivedDate);

  if (prior.some(row => row.voidDate && row.voidDate > receivedDate) || later.some(row => !row.reversed)) {
    throw new StateConflictError('A serial number overlaps an earlier Stock Lot', 'SERIAL_RECEIPT_OVERLAP');
  }
}

export async function createDualClockLotsAndLayersTx(
  tx: TezAccountTx,
  params: {
    organizationId: string;
    warehouseId: string;
    supplierId: string;
    sourceType: 'GRN' | 'VI';
    sourceId: string;
    receivedDate: string;
    lines: PreparedBillLotLine[];
  }
) {
  const lotIds: string[] = [];
  const serialLotIds: string[] = [];

  for (const item of params.lines) {
    if (!item.isStock) {
      continue;
    }

    const [lot] = await tx
      .insert(stockLots)
      .values({
        organizationId: params.organizationId,
        productId: item.productId,
        warehouseId: params.warehouseId,
        supplierId: params.supplierId,
        lotCode: item.lotCode,
        serialNumber: item.serialNumber,
        receivedDate: params.receivedDate,
        mfgDate: item.mfgDate,
        shelfExpiryDate: item.shelfExpiryDate,
        supplierWarrantyUntil: item.supplierWarrantyUntil,
        sourceDocType: params.sourceType,
        sourceDocId: params.sourceId,
        qtyReceivedBase: item.qty.toFixed(4),
        qtyRemainingBase: item.qty.toFixed(4),
      })
      .returning();

    if (!lot) {
      throw new DomainError('Failed to create dual-clock stock lot', 500, 'LOT_INSERT_FAILED');
    }

    if (lot.serialNumber) {
      serialLotIds.push(lot.id);
    }

    lotIds.push(lot.id);
    await tx.insert(inventoryCostLayers).values({
      organizationId: params.organizationId,
      productId: item.productId,
      warehouseId: params.warehouseId,
      lotId: lot.id,
      layerDate: params.receivedDate,
      sourceType: params.sourceType,
      sourceId: params.sourceId,
      qtyInBase: item.qty.toFixed(4),
      qtyRemainingBase: item.qty.toFixed(4),
      unitCostMinor: item.unitCostMinor,
      landedCostPerUnitMinor: 0n,
      remainingCostMinor: item.lineSub,
    });
    await tx.update(products).set({ purchaseCostMinor: item.unitCostMinor }).where(eq(products.id, item.productId));
  }

  /* Acquire active serial uniqueness before checking history. */
  await requireAvailableSerialsTx(tx, serialLotIds, params.receivedDate);

  return lotIds;
}
