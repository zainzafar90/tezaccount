import { importedStockMovements, stockHistoryCutoffTx } from '../inventory/imported-stock.js';
import { reportCategoryIdsTx, selectedValues } from './report-selection.js';
import { masterFieldFilter } from './master-field-filter.js';
import { sql } from 'drizzle-orm';
import type { TezAccountTx } from '@tezaccount/db';
import type { ReportRunRequest } from './report-types.js';

interface Movement extends Record<string, string | null> {
  date: string;
  sku: string;
  product: string;
  warehouse: string;
  serial: string | null;
  lot: string | null;
  source: string;
  document: string;
  qty: string;
  product_id: string;
  warehouse_id: string;
}

export async function stockMovementsTx(tx: TezAccountTx, req: ReportRunRequest, asOfDate: string, finished = false) {
  const org = req.organizationId;
  const categories = await reportCategoryIdsTx(tx, req);
  const productIds = selectedValues(req.productId, req.productIds);
  const warehouseIds = selectedValues(req.warehouseId, req.warehouseIds);
  const fields = masterFieldFilter(sql`p.custom_fields`, req);
  const cutoff = await stockHistoryCutoffTx(tx, org);
  const filter = sql`
        ${finished ? sql`AND (p.product_type = 'assembly' OR p.id IN (
          SELECT product_id FROM inventory_cost_layers
          WHERE organization_id = ${org} AND source_type = 'ASM' AND layer_date <= ${asOfDate}
        ))` : sql.empty()}
        ${fields ? sql`AND ${fields}` : sql.empty()}
        ${categories ? sql`AND p.category_id IN ${categories}` : sql.empty()}
        ${productIds ? sql`AND p.id IN ${productIds}` : sql.empty()}
        ${warehouseIds ? sql`AND w.id IN ${warehouseIds}` : sql.empty()}
  `;
  const through = cutoff && cutoff < asOfDate ? cutoff : asOfDate;
  const prior = cutoff && !req.serialNumber ? sql`
    UNION ALL
    SELECT h.sku, h.product, h.warehouse, h.product_id, h.warehouse_id, h.serial, h.lot,
      h.document, h.source, h.date, h.qty::text, NULL, 0, h.id, h.qty
    FROM (${importedStockMovements(org, through, filter)}) h
    ${req.fromDate ? sql`WHERE h.date >= ${req.fromDate}` : sql.empty()}
  ` : sql.empty();
  const result = await tx.execute<Movement>(sql`
    WITH layers AS (
      SELECT l.*, s.serial_number AS serial, s.lot_code AS lot, p.name AS product, p.code AS sku, w.name AS warehouse
      FROM inventory_cost_layers l
      JOIN products p ON (p.organization_id,p.id) = (l.organization_id,l.product_id)
      JOIN warehouses w ON (w.organization_id,w.id) = (l.organization_id,l.warehouse_id)
      LEFT JOIN stock_lots s ON (s.organization_id,s.id) = (l.organization_id,l.lot_id)
      WHERE l.organization_id = ${org} AND l.layer_date <= ${asOfDate}
        ${filter}
        ${req.serialNumber ? sql`AND lower(btrim(s.serial_number)) = lower(btrim(${req.serialNumber}))` : sql.empty()}
    ), movements AS (
      SELECT l.id, l.created_at, l.source_type AS source, l.qty_in_base AS qty,
        coalesce(t.transfer_date, l.layer_date) AS date, v.entry_date AS reversed,
        coalesce(t.transfer_number, g.doc_number, b.bill_number, i.invoice_number, j.voucher_no, l.lot, l.source_id::text) AS document
      FROM layers l
      LEFT JOIN stock_transfers t ON t.organization_id = ${org} AND t.id = l.source_id AND l.source_type = 'TRF'
      LEFT JOIN fulfillment_notes g ON g.organization_id = ${org} AND g.id = l.source_id AND l.source_type = 'GRN'
      LEFT JOIN goods_receipt_lines r ON r.organization_id = ${org} AND r.lot_id = l.lot_id AND r.receipt_id = g.id
      LEFT JOIN supplier_bills b ON b.organization_id = ${org} AND b.id = l.source_id AND l.source_type = 'VI'
      LEFT JOIN sales_invoices i ON i.organization_id = ${org} AND i.id = l.source_id AND l.source_type = 'SC'
      LEFT JOIN journal_entries j ON j.organization_id = ${org} AND j.id = coalesce(r.journal_entry_id, b.journal_entry_id, i.journal_entry_id, l.source_id)
      LEFT JOIN journal_entries v ON v.organization_id = ${org} AND v.id = coalesce(b.voided_by_journal_id, j.reversed_by_entry_id)
      ${cutoff ? sql`WHERE l.source_type NOT IN ('history_pool', 'history_residual')` : sql.empty()}
      UNION ALL
      SELECT l.id, c.created_at, c.consumer_type, -c.qty_consumed_base,
        coalesce(c.effective_date, t.transfer_date, g.doc_date, a.claim_date, j.entry_date, c.created_at::date::text),
        coalesce(g.dispatch_voided_on, v.entry_date),
        coalesce(t.transfer_number, g.doc_number, a.claim_number, i.invoice_number, j.voucher_no, c.consumer_id::text)
      FROM layers l
      JOIN cost_layer_consumptions c ON c.organization_id = ${org} AND c.cost_layer_id = l.id
      LEFT JOIN stock_transfers t ON t.organization_id = ${org} AND t.id = c.consumer_id AND c.consumer_type = 'TRF'
      LEFT JOIN fulfillment_notes g ON g.organization_id = ${org} AND g.id = c.consumer_id AND c.consumer_type = 'GDN'
      LEFT JOIN claims a ON a.organization_id = ${org} AND a.id = c.consumer_id AND c.consumer_type = 'CLM'
      LEFT JOIN sales_invoices i ON i.organization_id = ${org} AND i.id = c.consumer_id AND c.consumer_type = 'SI'
      LEFT JOIN journal_entries j ON j.organization_id = ${org} AND j.id = c.journal_entry_id
      LEFT JOIN journal_entries v ON v.organization_id = ${org} AND v.id = j.reversed_by_entry_id
    ), combined AS (
    SELECT l.sku, l.product, l.warehouse, l.product_id, l.warehouse_id, l.serial, l.lot, m.document, e.source, e.date, e.qty::text,
      m.created_at, e.seq, m.id, e.qty AS signed_qty
    FROM movements m JOIN layers l USING (id)
    CROSS JOIN LATERAL (VALUES (m.date, m.source, m.qty, 0), (m.reversed, 'REV ' || m.source, -m.qty, 1)) e(date, source, qty, seq)
    WHERE e.date <= ${asOfDate}
      ${req.fromDate ? sql`AND e.date >= ${req.fromDate}` : sql.empty()}
    ${prior}
    )
    SELECT sku, product, warehouse, product_id, warehouse_id, serial, lot, document, source, date, qty
    FROM combined ORDER BY date, created_at NULLS FIRST, seq, signed_qty, id, source, document
  `);

  return result.rows;
}
