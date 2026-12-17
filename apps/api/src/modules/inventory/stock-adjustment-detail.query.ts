import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
  accounts, costLayerConsumptions, inventoryCostLayers, journalEntries, journalLines, products, stockLots, warehouses,
  withTenantTx, type TezAccountDb,
} from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { NotFoundError } from '../../infra/errors.js';
import type { ActorRole } from '../../infra/tenant-context.js';
import { isCostHiddenForActorTx } from '../pdf/pdf-access.helper.js';
import { stockHistoryCutoffTx } from './imported-stock.js';

type Actor = { actorId?: string; actorRole: ActorRole; hideCostAndMargin?: boolean; permissions?: Record<string, string[]> };

interface ImportedLineRow extends Record<string, unknown> {
  doc_type: string;
  effective_date: string;
  reference: string | null;
  title: string | null;
  product_code: string;
  product_name: string;
  warehouse_name: string | null;
  quantity: string;
  rate: string | null;
  value_minor: string;
}

export interface StockAdjustmentDetailLine {
  productCode: string;
  productName: string;
  warehouseName: string;
  lotCode: string | null;
  serialNumber: string | null;
  qty: number;
  unitCost: number | null;
  lineValue: number | null;
}

export async function getStockAdjustmentDetail(
  db: TezAccountDb,
  organizationId: string,
  adjustmentId: string,
  actor?: Actor
) {
  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const hideCost = actor
        ? await isCostHiddenForActorTx(tx, organizationId, actor.actorId, actor.actorRole, actor.permissions, actor.hideCostAndMargin)
        : false;
      const cutoff = await stockHistoryCutoffTx(tx, organizationId);
      const [journal] = await tx
        .select()
        .from(journalEntries)
        .where(and(
          eq(journalEntries.organizationId, organizationId),
          eq(journalEntries.id, adjustmentId),
          inArray(journalEntries.voucherType, ['ADI', 'ADO'])
        ))
        .limit(1);

      const useImported = Boolean(cutoff && (!journal || journal.sourceEntityType === 'octal_history'));
      let lines: StockAdjustmentDetailLine[];
      let voucherNo = journal?.voucherNo ?? '';
      let date = journal?.entryDate ?? '';
      let direction: 'in' | 'out' = journal?.voucherType === 'ADO' ? 'out' : 'in';
      let reference = journal?.reference ?? '';
      const memo = journal?.memo ?? '';

      if (useImported && cutoff) {
        const { rows } = await tx.execute<ImportedLineRow>(sql`
          SELECT m.doc_type, m.effective_date::text AS effective_date, m.reference, m.title,
            p.code AS product_code, p.name AS product_name, w.name AS warehouse_name,
            m.quantity::text AS quantity, m.rate::text AS rate, m.value_minor::text AS value_minor
          FROM imported.movements m
          JOIN products p ON (p.organization_id, p.id) = (m.organization_id, m.product_id)
          LEFT JOIN warehouses w ON (w.organization_id, w.id) = (m.organization_id, m.warehouse_id)
          WHERE m.organization_id = ${organizationId}
            AND m.doc_type IN ('ADI', 'ADO')
            AND m.effective_date <= ${cutoff}::date
            AND coalesce(m.journal_id, m.source_document) = ${adjustmentId}::uuid
          ORDER BY p.code ASC, m.id ASC
        `);

        if (rows.length === 0 && !journal) {
          throw new NotFoundError('Stock adjustment not found');
        }

        const first = rows[0];

        if (first) {
          voucherNo = voucherNo || first.reference || adjustmentId.slice(0, 8);
          date = date || first.effective_date;
          direction = first.doc_type === 'ADO' ? 'out' : 'in';
          reference = reference || first.title || '';
        }

        lines = rows.map((row) => {
          const qty = Math.abs(Number(row.quantity));
          const valMinor = BigInt(row.value_minor || '0');
          const lineValue = hideCost ? null : minorToNumber(valMinor);
          let rateNum = 0;

          if (row.rate !== null) {
            rateNum = Number(row.rate);
          } else if (qty > 0 && lineValue !== null) {
            rateNum = lineValue / qty;
          }

          return {
            productCode: row.product_code, productName: row.product_name, warehouseName: row.warehouse_name ?? 'Main',
            lotCode: null, serialNumber: null, qty, unitCost: hideCost ? null : rateNum, lineValue,
          };
        });
      } else {
        if (!journal) {
          throw new NotFoundError('Stock adjustment not found');
        }

        if (journal.voucherType === 'ADI') {
          const rows = await tx
            .select({
              code: products.code, name: products.name, warehouse: warehouses.name, lotCode: stockLots.lotCode,
              serialNumber: stockLots.serialNumber, qty: inventoryCostLayers.qtyInBase, unitCostMinor: inventoryCostLayers.unitCostMinor,
            })
            .from(inventoryCostLayers)
            .innerJoin(products, and(eq(products.organizationId, organizationId), eq(products.id, inventoryCostLayers.productId)))
            .innerJoin(warehouses, and(eq(warehouses.organizationId, organizationId), eq(warehouses.id, inventoryCostLayers.warehouseId)))
            .leftJoin(stockLots, and(eq(stockLots.organizationId, organizationId), eq(stockLots.id, inventoryCostLayers.lotId)))
            .where(and(eq(inventoryCostLayers.organizationId, organizationId), eq(inventoryCostLayers.sourceType, 'ADI'), eq(inventoryCostLayers.sourceId, journal.id)))
            .orderBy(asc(products.code), asc(inventoryCostLayers.id));

          lines = rows.map((r) => {
            const qty = Number(r.qty);
            const unitCost = minorToNumber(r.unitCostMinor);

            return {
              productCode: r.code, productName: r.name, warehouseName: r.warehouse, lotCode: r.lotCode,
              serialNumber: r.serialNumber, qty, unitCost: hideCost ? null : unitCost, lineValue: hideCost ? null : unitCost * qty,
            };
          });
        } else {
          const rows = await tx
            .select({
              code: products.code, name: products.name, warehouse: warehouses.name, lotCode: stockLots.lotCode, serialNumber: stockLots.serialNumber,
              qty: costLayerConsumptions.qtyConsumedBase, unitCostMinor: costLayerConsumptions.unitTotalCostMinor, totalCostMinor: costLayerConsumptions.totalCostMinor,
            })
            .from(costLayerConsumptions)
            .innerJoin(inventoryCostLayers, and(eq(inventoryCostLayers.organizationId, organizationId), eq(inventoryCostLayers.id, costLayerConsumptions.costLayerId)))
            .innerJoin(products, and(eq(products.organizationId, organizationId), eq(products.id, inventoryCostLayers.productId)))
            .innerJoin(warehouses, and(eq(warehouses.organizationId, organizationId), eq(warehouses.id, inventoryCostLayers.warehouseId)))
            .leftJoin(stockLots, and(eq(stockLots.organizationId, organizationId), eq(stockLots.id, inventoryCostLayers.lotId)))
            .where(and(eq(costLayerConsumptions.organizationId, organizationId), eq(costLayerConsumptions.consumerType, 'ADO'), eq(costLayerConsumptions.consumerId, journal.id)))
            .orderBy(asc(products.code), asc(costLayerConsumptions.id));

          lines = rows.map((r) => ({
            productCode: r.code, productName: r.name, warehouseName: r.warehouse, lotCode: r.lotCode, serialNumber: r.serialNumber,
            qty: Number(r.qty), unitCost: hideCost ? null : minorToNumber(r.unitCostMinor), lineValue: hideCost ? null : minorToNumber(r.totalCostMinor),
          }));
        }
      }

      const jRows = journal && !hideCost
        ? await tx
            .select({ code: accounts.code, account: accounts.name, description: journalLines.description, debit: journalLines.debitBaseMinor, credit: journalLines.creditBaseMinor })
            .from(journalLines)
            .innerJoin(accounts, and(eq(accounts.organizationId, organizationId), eq(accounts.id, journalLines.accountId)))
            .where(and(eq(journalLines.organizationId, organizationId), eq(journalLines.journalEntryId, journal.id)))
            .orderBy(asc(journalLines.lineNo))
        : [];
      const totalQty = lines.reduce((sum, l) => sum + l.qty, 0);
      let totalValue: number | null = null;

      if (!hideCost) {
        totalValue = jRows.length > 0
          ? minorToNumber(jRows.reduce((s, r) => s + r.debit, 0n))
          : lines.reduce((s, l) => s + (l.lineValue ?? 0), 0);
      }

      return {
        hideCostAndMargin: hideCost,
        adjustment: { id: adjustmentId, voucherNo, direction, date, reference, memo, itemCount: lines.length, totalQty, totalValue },
        lines,
        journalLines: jRows.map((r) => ({
          code: r.code, account: r.account, description: r.description ?? '',
          debit: minorToNumber(r.debit), credit: minorToNumber(r.credit),
        })),
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}
