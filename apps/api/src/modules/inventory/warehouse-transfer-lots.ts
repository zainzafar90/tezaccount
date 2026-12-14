import { inArray } from 'drizzle-orm';
import { inventoryCostLayers, stockLots, type TezAccountTx } from '@tezaccount/db';
import type { consumeInventoryTx } from './lot-consumption.js';

type TransferSplit = Awaited<ReturnType<typeof consumeInventoryTx>>['consumed']['splits'][number];
type TransferSources = Awaited<ReturnType<typeof loadTransferSourcesTx>>;

export async function loadTransferSourcesTx(tx: TezAccountTx, splits: TransferSplit[]) {
  const sourceLotIds = [...new Set(splits.map((s) => s.lotId).filter(Boolean))] as string[];
  const sourceLayerIds = [...new Set(splits.map((s) => s.layerId))];
  const [srcLotRows, srcLayerRows] = await Promise.all([
    sourceLotIds.length > 0
      ? tx.select().from(stockLots).where(inArray(stockLots.id, sourceLotIds))
      : Promise.resolve([]),
    sourceLayerIds.length > 0
      ? tx
          .select({ id: inventoryCostLayers.id, layerDate: inventoryCostLayers.layerDate })
          .from(inventoryCostLayers)
          .where(inArray(inventoryCostLayers.id, sourceLayerIds))
      : Promise.resolve([]),
  ]);
  const srcLotById = new Map(srcLotRows.map((l) => [l.id, l]));
  const srcLayerDateById = new Map(srcLayerRows.map((l) => [l.id, l.layerDate]));

  return { srcLotById, srcLayerDateById };
}

export async function createTransferDestinationLotsTx(
  tx: TezAccountTx,
  params: {
    organizationId: string;
    productId: string;
    toWarehouseId: string;
    transferId: string;
    transferNumber: string;
    transferDate: string;
    splits: TransferSplit[];
    sources: TransferSources;
  }
) {
  /* Preserve lot warranty, shelf expiry, FIFO layer date */
  for (const split of params.splits) {
    const src = split.lotId ? params.sources.srcLotById.get(split.lotId) : undefined;
    const [destLot] = await tx
      .insert(stockLots)
      .values({
        organizationId: params.organizationId,
        productId: params.productId,
        warehouseId: params.toWarehouseId,
        supplierId: src?.supplierId ?? null,
        lotCode: src?.lotCode ?? `${params.transferNumber}-LOT`,
        serialNumber: src?.serialNumber ?? null,
        receivedDate: src?.receivedDate ?? params.transferDate,
        mfgDate: src?.mfgDate ?? null,
        shelfExpiryDate: src?.shelfExpiryDate ?? null,
        supplierWarrantyUntil: src?.supplierWarrantyUntil ?? null,
        sourceDocType: 'TRF',
        sourceDocId: params.transferId,
        qtyReceivedBase: split.qtyConsumed.toFixed(4),
        qtyRemainingBase: split.qtyConsumed.toFixed(4),
      })
      .returning();

    await tx.insert(inventoryCostLayers).values({
      organizationId: params.organizationId,
      productId: params.productId,
      warehouseId: params.toWarehouseId,
      lotId: destLot?.id ?? null,
      layerDate: params.sources.srcLayerDateById.get(split.layerId) ?? params.transferDate,
      sourceType: 'TRF',
      sourceId: params.transferId,
      qtyInBase: split.qtyConsumed.toFixed(4),
      qtyRemainingBase: split.qtyConsumed.toFixed(4),
      unitCostMinor: split.unitTotalCostMinor,
      landedCostPerUnitMinor: 0n,
      remainingCostMinor: split.totalCostMinor,
    });
  }
}
