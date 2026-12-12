import { and, eq, isNull, lte, ne } from 'drizzle-orm';
import { inventoryCostLayers as layers } from '@tezaccount/db';

export const historicalResidual = 'history_residual';

export function carryingAmountAt(asOfDate: string) {
  return and(
    eq(layers.sourceType, historicalResidual), lte(layers.layerDate, asOfDate),
    eq(layers.qtyInBase, '0'), eq(layers.qtyRemainingBase, '0'), isNull(layers.lotId),
    eq(layers.unitCostMinor, 0n), eq(layers.landedCostPerUnitMinor, 0n), ne(layers.remainingCostMinor, 0n)
  );
}
