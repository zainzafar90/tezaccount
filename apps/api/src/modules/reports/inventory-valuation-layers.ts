import { and, eq } from 'drizzle-orm';
import { inventoryCostLayers as layers, type TezAccountTx } from '@tezaccount/db';
import { carryingAmountAt, historicalResidual } from '../inventory/historical-carrying-amount.js';
import { reconstructHistoricalLayersTx, type HistoricalLayer } from './historical-stock.helper.js';
import { matchesSelection } from './report-selection.js';
import type { ReportRunRequest } from './report-types.js';

export const carryingAmountLabel = 'Historical carrying amount (no units)';

export function isCarryingAmount(layer: HistoricalLayer) {
  return layer.sourceType === historicalResidual;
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
    eq(layers.organizationId, req.organizationId), carryingAmountAt(asOfDate),
    matchesSelection(layers.productId, req.productId, req.productIds),
    req.warehouseId ? eq(layers.warehouseId, req.warehouseId) : undefined
  ));

  for (const amount of amounts) {
    if (amount.valuationMinor !== null) {
      result.push({
        ...amount, sourceType: historicalResidual, valuationMinor: amount.valuationMinor, qtyAsOf: 0, unitTotalMinor: 0n, lotId: null,
      });
    }
  }

  return result;
}
