import { and, eq, inArray } from 'drizzle-orm';
import { assertEntryDateUnlocked, convertQtyToBaseUnits } from '@tezaccount/accounting-core';
import {
  auditLogs, costLayerConsumptions, products, productUoms, stockTransfers, warehouses, withTenantTx, type TezAccountDb,
} from '@tezaccount/db';
import type { CreateStockTransferInput } from '@tezaccount/shared';
import { DomainError, NotFoundError } from '../../infra/errors.js';
import { runIdempotentTx } from '../../infra/idempotency.js';
import { resolveTenantDefaultsTx, todayIsoDate } from '../../infra/tenant-context.js';
import { nextDocumentNumberTx } from '../ledger/document-sequence.js';
import { assertActiveBusinessUnitsTx } from '../ledger/journal-dimensions.js';
import { resolveActorLockPolicyTx } from '../ledger/journal-writer.js';
import { consumeInventoryTx } from './lot-consumption.js';
import { createTransferDestinationLotsTx, loadTransferSourcesTx } from './warehouse-transfer-lots.js';

export { createWarehouse } from './warehouse.service.js';

export async function transferStockBetweenWarehouses(
  db: TezAccountDb,
  input: CreateStockTransferInput & { organizationId: string; actorId?: string; idempotencyKey?: string }
) {
  return withTenantTx(db, input.organizationId, async (tx) => {
    const { organizationId, actorId, idempotencyKey, ...payload } = input;
    const { result, replayed } = await runIdempotentTx(tx, {
      organizationId,
      scope: 'POST:/api/inventory/transfers',
      idempotencyKey,
      requestPayload: payload,
      statusCode: 201,
      execute: async () => {
        if (payload.fromWarehouseId === payload.toWarehouseId) {
          throw new DomainError('Source and destination warehouses must differ', 400, 'SAME_WAREHOUSE');
        }

        const lockPolicy = await resolveActorLockPolicyTx(tx, organizationId, actorId);

        if (lockPolicy) {
          assertEntryDateUnlocked(payload.transferDate, lockPolicy, todayIsoDate());
        }

        const [defaults, whRows, [product]] = await Promise.all([
          resolveTenantDefaultsTx(tx, organizationId),
          tx
            .select()
            .from(warehouses)
            .where(
              and(
                eq(warehouses.organizationId, organizationId),
                inArray(warehouses.id, [payload.fromWarehouseId, payload.toWarehouseId])
              )
            ),
          tx
            .select()
            .from(products)
            .where(and(eq(products.id, payload.productId), eq(products.organizationId, organizationId)))
            .limit(1),
        ]);
        const fromWh = whRows.find((w) => w.id === payload.fromWarehouseId && w.status === 'active');
        const toWh = whRows.find((w) => w.id === payload.toWarehouseId && w.status === 'active');

        if (!fromWh || !toWh || !product) {
          throw new NotFoundError('Active source/destination warehouse or product not found');
        }

        if (fromWh.warehouseType === 'quarantine_claim' || toWh.warehouseType === 'quarantine_claim') {
          throw new DomainError(
            'Quarantine claim warehouses cannot be used in stock transfers; use Claims/RMA workflows',
            400,
            'QUARANTINE_TRANSFER_FORBIDDEN'
          );
        }

        let qtyBase = payload.qty;

        if (payload.uomId && payload.uomId !== product.baseUomId) {
          const [uomConv] = await tx
            .select()
            .from(productUoms)
            .where(and(eq(productUoms.productId, product.id), eq(productUoms.uomId, payload.uomId)))
            .limit(1);

          if (!uomConv) {
            throw new DomainError('UOM conversion not configured for product', 400, 'UOM_NOT_CONFIGURED');
          }

          qtyBase = convertQtyToBaseUnits(payload.qty, Number(uomConv.conversionFactor));
        }

        const method =
          product.trackShelfExpiry || product.warrantyCapPolicy === 'capped_by_supplier' ? 'fefo' : 'fifo';

        await assertActiveBusinessUnitsTx(tx, organizationId, [product.defaultBusinessUnitId]);

        const { consumed } = await consumeInventoryTx(tx, {
          issueDate: payload.transferDate,
          productId: product.id,
          warehouseId: fromWh.id,
          qty: qtyBase,
          method,
          pinnedLotId: payload.lotId, serialNumber: payload.serialNumber,
        });
        const sources = await loadTransferSourcesTx(tx, consumed.splits);
        const transferNumber = await nextDocumentNumberTx(tx, organizationId, defaults.branchId, 'TRF');

        const [transfer] = await tx
          .insert(stockTransfers)
          .values({
            organizationId,
            transferNumber,
            transferDate: payload.transferDate,
            fromWarehouseId: fromWh.id,
            toWarehouseId: toWh.id,
            productId: product.id,
            businessUnitId: product.defaultBusinessUnitId ?? null,
            qtyBase: qtyBase.toFixed(4),
            totalCostMinor: consumed.totalCostMinor,
            notes: payload.notes ?? null,
            createdBy: actorId,
          })
          .returning();

        if (!transfer) {
          throw new DomainError('Failed to record stock transfer', 500, 'TRANSFER_INSERT_FAILED');
        }

        await tx.insert(costLayerConsumptions).values(
          consumed.splits.map((split) => ({
            organizationId,
            costLayerId: split.layerId,
            consumerType: 'TRF',
            consumerId: transfer.id,
            qtyConsumedBase: split.qtyConsumed.toFixed(4),
            unitTotalCostMinor: split.unitTotalCostMinor,
            totalCostMinor: split.totalCostMinor,
          }))
        );

        await createTransferDestinationLotsTx(tx, {
          organizationId, productId: product.id, toWarehouseId: toWh.id, transferId: transfer.id,
          transferNumber, transferDate: payload.transferDate, splits: consumed.splits, sources,
        });

        await tx.insert(auditLogs).values({
          organizationId,
          actorId,
          eventType: 'transfer',
          entityType: 'stock_transfer',
          entityId: transfer.id,
          diffJson: { transferNumber, from: fromWh.code, to: toWh.code, qtyBase, totalCostMinor: consumed.totalCostMinor.toString() },
        });

        return {
          id: transfer.id,
          transferNumber,
          qtyBase,
          totalCostMinor: consumed.totalCostMinor.toString(),
        };
      },
    });

    return { transfer: result, replayed };
  });
}
