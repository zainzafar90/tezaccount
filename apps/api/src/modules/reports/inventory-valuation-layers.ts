import { and, eq, sql } from 'drizzle-orm';
import { inventoryCostLayers as layers, type TezAccountTx } from '@tezaccount/db';
import { minorToNumber, toMinor } from '@tezaccount/shared';
import { StateConflictError } from '../../infra/errors.js';
import { carryingAmountAt, historicalResidual } from '../inventory/historical-carrying-amount.js';
import { importedStockMovements, stockHistoryCutoffTx } from '../inventory/imported-stock.js';
import { NOMINAL_CODES } from '../ledger/nominal-codes.js';
import { reconstructHistoricalLayersTx, type HistoricalLayer } from './historical-stock.helper.js';
import { matchesSelection } from './report-selection.js';
import type { ReportRunRequest } from './report-types.js';

type Position = { product_id: string; warehouse_id: string; qty: string; value: string; unit: string; locations: number };

async function importedValuationTx(tx: TezAccountTx, org: string, day: string, cutoff: string): Promise<HistoricalLayer[]> {
  const { rows } = await tx.execute<Position>(sql`
    WITH movements AS (${importedStockMovements(org, day, sql.empty())}),
    location AS (
      SELECT min(warehouse_id::text) AS id, count(DISTINCT warehouse_id)::int AS locations
      FROM imported.movements WHERE organization_id = ${org} AND effective_date <= ${cutoff}::date
    ), positions AS (
      SELECT product_id, min(warehouse_id::text) AS warehouse_id, count(DISTINCT warehouse_id)::int AS locations,
        sum(qty) AS qty, sum(value_minor) FILTER (WHERE source = 'OS') AS opening
      FROM movements GROUP BY product_id
    ), posted AS (
      SELECT l.product_id, sum(l.debit_base_minor - l.credit_base_minor) AS amount
      FROM journal_entries j
      JOIN journal_lines l ON (l.organization_id, l.journal_entry_id) = (j.organization_id, j.id)
      JOIN accounts a ON (a.organization_id, a.id) = (l.organization_id, l.account_id)
      WHERE j.organization_id = ${org} AND j.source_entity_type = 'octal_history' AND j.status = 'posted'
        AND j.voucher_type <> 'OS' AND j.entry_date <= ${day} AND a.code = ${NOMINAL_CODES.STOCK}
      GROUP BY l.product_id
    )
    SELECT product_id, coalesce(warehouse_id, location.id) AS warehouse_id,
      coalesce(positions.locations, location.locations) AS locations, coalesce(qty, 0)::text AS qty,
      (coalesce(opening, 0) + coalesce(amount, 0))::text AS value,
      coalesce(round((coalesce(opening, 0) + coalesce(amount, 0)) / nullif(qty, 0)), 0)::text AS unit
    FROM positions FULL JOIN posted USING (product_id) CROSS JOIN location
    WHERE qty <> 0 OR coalesce(opening, 0) + coalesce(amount, 0) <> 0
  `);

  return rows.map(row => {
    if (!row.product_id || row.locations !== 1) {
      throw new StateConflictError('Cannot attribute historical Stock value to a location', 'INCOMPLETE_STOCK_HISTORY');
    }

    const qty = toMinor(row.qty, 4);
    const valuationMinor = BigInt(row.value);
    const unitTotalMinor = BigInt(row.unit);

    return {
      id: row.product_id, productId: row.product_id, warehouseId: row.warehouse_id, lotId: null,
      sourceType: qty === 0n ? historicalResidual : 'Historical stock', layerDate: day,
      qtyAsOf: minorToNumber(qty, 4), valuationMinor, unitTotalMinor,
    };
  });
}

export const carryingAmountLabel = 'Historical carrying amount (no units)';

export function isCarryingAmount(layer: HistoricalLayer) {
  return layer.sourceType === historicalResidual;
}

export async function inventoryValuationLayersTx(tx: TezAccountTx, req: ReportRunRequest, variant: string, asOfDate: string) {
  const cutoff = await stockHistoryCutoffTx(tx, req.organizationId);
  const history = await reconstructHistoricalLayersTx(tx, req.organizationId, asOfDate, req);

  if (cutoff && asOfDate < cutoff && !req.serialNumber) {
    const earlier = await importedValuationTx(tx, req.organizationId, asOfDate, cutoff);

    history.push(...earlier);
  }

  const result = history.filter(layer => !isCarryingAmount(layer));

  if (req.serialNumber || !['stock_valuation', 'advanced_stock'].includes(variant)) {
    return result;
  }

  result.push(...history.filter(isCarryingAmount));

  const amounts = await tx.select({
    id: layers.id, productId: layers.productId, warehouseId: layers.warehouseId, layerDate: layers.layerDate,
    valuationMinor: layers.remainingCostMinor,
  }).from(layers).where(and(
    eq(layers.organizationId, req.organizationId), carryingAmountAt(asOfDate),
    matchesSelection(layers.productId, req.productId, req.productIds),
    matchesSelection(layers.warehouseId, req.warehouseId, req.warehouseIds)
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
