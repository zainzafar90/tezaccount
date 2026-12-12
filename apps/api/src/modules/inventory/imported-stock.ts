import { sql, type SQL } from 'drizzle-orm';
import type { TezAccountTx } from '@tezaccount/db';
import { StateConflictError } from '../../infra/errors.js';

export async function stockHistoryCutoffTx(tx: TezAccountTx, org: string) {
  const { rows: [row] } = await tx.execute<{ cutoff: string | null; valid: boolean }>(sql`
    SELECT max(layer_date)::text AS cutoff,
      min(layer_date) = max(layer_date) AND to_regclass('imported.movements') IS NOT NULL
        AND current_setting('transaction_read_only') = 'on'
        AND current_setting('transaction_isolation') IN ('repeatable read', 'serializable') AS valid
    FROM inventory_cost_layers
    WHERE organization_id = ${org} AND source_type = 'history_pool'
  `);

  if (!row || (row.cutoff && !row.valid)) {
    throw new StateConflictError('Historical stock evidence is unavailable', 'INCOMPLETE_STOCK_HISTORY');
  }

  return row.cutoff;
}

export function importedStockMovements(org: string, through: string, filter: SQL) {
  return sql`
    SELECT m.id, p.code AS sku, p.name AS product, w.name AS warehouse, m.product_id, m.warehouse_id,
      NULL::text AS serial, NULL::text AS lot, coalesce(j.voucher_no, m.reference, m.doc_type) AS document,
      m.doc_type AS source, m.effective_date::text AS date, m.quantity AS qty, m.value_minor, m.source_document
    FROM imported.movements m
    JOIN products p ON (p.organization_id, p.id) = (m.organization_id, m.product_id)
    JOIN warehouses w ON (w.organization_id, w.id) = (m.organization_id, m.warehouse_id)
    LEFT JOIN journal_entries j ON (j.organization_id, j.id) = (m.organization_id, m.journal_id)
    WHERE m.organization_id = ${org} AND m.effective_date <= ${through}::date AND p.product_type IN ('stock', 'assembly')
      ${filter}
  `;
}
