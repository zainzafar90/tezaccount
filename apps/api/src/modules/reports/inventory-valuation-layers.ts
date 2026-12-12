import { and, eq, isNull, lte, ne } from 'drizzle-orm';
import { inventoryCostLayers as layers, type TezAccountTx } from '@tezaccount/db';
import { reconstructHistoricalLayersTx, type HistoricalLayer } from './historical-stock.helper.js';
import { matchesSelection } from './report-selection.js';
import type { ReportRunRequest } from './report-types.js';

const residual = 'history_residual';

export const carryingAmountLabel = 'Historical carrying amount (no units)';

export function isCarryingAmount(layer: HistoricalLayer) {
  return layer.sourceType === residual;
}

export async function inventoryValuationLayersTx(tx: TezAccountTx, req: ReportRunRequest, variant: string, asOfDate: string) {
  const history = await reconstructHistoricalLayersTx(tx, req.organizationId, asOfDate, req);
  const result = history.filter(layer => !isCarryingAmount(layer));

  if (req.serialNumber || !['stock_valuation', 'advanced_stock'].includes(variant)) {
    return result;
  }

  const amounts = await tx.select({
    id: layers.id, productId: layers.productId, warehouseId: layers.warehouseId, layerDate: layers.layerDate,
    valuationMinor: layers.remainingCostMinor,
  }).from(layers).where(and(
    eq(layers.organizationId, req.organizationId), eq(layers.sourceType, residual), lte(layers.layerDate, asOfDate),
    matchesSelection(layers.productId, req.productId, req.productIds),
    req.warehouseId ? eq(layers.warehouseId, req.warehouseId) : undefined,
    eq(layers.qtyInBase, '0'), eq(layers.qtyRemainingBase, '0'), isNull(layers.lotId),
    eq(layers.unitCostMinor, 0n), eq(layers.landedCostPerUnitMinor, 0n), ne(layers.remainingCostMinor, 0n)
  ));

  for (const amount of amounts) {
    if (amount.valuationMinor !== null) {
      result.push({
        ...amount, sourceType: residual, valuationMinor: amount.valuationMinor, qtyAsOf: 0, unitTotalMinor: 0n, lotId: null,
      });
    }
  }

  return result;
}
