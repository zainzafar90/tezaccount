import { and, eq, isNotNull, notInArray } from 'drizzle-orm';
import {
  accounts, claims, costLayerConsumptions, products, warehouses, withTenantTx, type TezAccountDb,
} from '@tezaccount/db';
import { minorToNumber, type StockAdjustmentInput } from '@tezaccount/shared';
import { DomainError, NotFoundError } from '../../infra/errors.js';
import { runIdempotentTx } from '../../infra/idempotency.js';
import { resolveTenantDefaultsTx } from '../../infra/tenant-context.js';
import { nextDocumentNumberTx } from '../ledger/document-sequence.js';
import { assertActiveBusinessUnitsTx } from '../ledger/journal-dimensions.js';
import { postJournalInTx } from '../ledger/journal-writer.js';
import { NOMINAL_CODES } from '../ledger/nominal-codes.js';
import { consumeInventoryTx } from './lot-consumption.js';
import { postStockAdjustmentInTx } from './stock-adjustment-in.js';

export interface StockAdjustmentCommand extends StockAdjustmentInput {
  organizationId: string;
  actorId?: string;
  idempotencyKey?: string;
}

export async function recordStockAdjustment(db: TezAccountDb, input: StockAdjustmentCommand) {
  return withTenantTx(db, input.organizationId, async (tx) => {
    const { result, statusCode, replayed } = await runIdempotentTx(tx, {
      organizationId: input.organizationId,
      scope: 'stock_adjustment',
      idempotencyKey: input.idempotencyKey,
      requestPayload: {
        direction: input.direction,
        productId: input.productId,
        date: input.date,
        qty: input.qty,
        unitCostMajor: input.unitCostMajor ?? null,
        unitCostMinor: input.unitCostMinor ?? null,
        offsetAccountCode: input.offsetAccountCode ?? null,
        lotCode: input.lotCode ?? null,
        serialNumber: input.serialNumber, warehouseId: input.warehouseId,
        shelfExpiryDate: input.shelfExpiryDate ?? null,
        supplierWarrantyDays: input.supplierWarrantyDays ?? null,
        reference: input.reference ?? null,
      },
      statusCode: 201,
      execute: async () => {
        const defaults = await resolveTenantDefaultsTx(tx, input.organizationId);
        const [product] = await tx.select().from(products).where(eq(products.id, input.productId));

        if (!product) {
          throw new NotFoundError(`Product not found: ${input.productId}`);
        }

        if ((input.serialNumber && input.qty !== 1) || (input.direction === 'in' && product.trackSerials && !input.serialNumber)) {
          throw new DomainError('Enter one serial number per unit', 400, 'INVALID_SERIAL_QUANTITY');
        }

        const unitId = product.defaultBusinessUnitId ?? undefined;

        await assertActiveBusinessUnitsTx(tx, input.organizationId, [unitId]);

        const offsetCode = input.offsetAccountCode ?? NOMINAL_CODES.SUPPLIES_EXPENSE;
        const [offsetAcct] = await tx.select().from(accounts).where(eq(accounts.code, offsetCode));

        if (!offsetAcct || offsetAcct.status !== 'active' || offsetAcct.isBankOrCash || offsetAcct.isControlAccount) {
          throw new DomainError(`Account ${offsetCode} is not allowed as a stock adjustment offset`, 400, 'INVALID_OFFSET_NOMINAL');
        }

        const targetWhId = input.warehouseId ?? defaults.mainWarehouseId;
        const [targetWh] = await tx.select({ id: warehouses.id, warehouseType: warehouses.warehouseType }).from(warehouses)
          .where(and(eq(warehouses.id, targetWhId), eq(warehouses.status, 'active'), eq(warehouses.organizationId, input.organizationId))).limit(1);

        if (!targetWh) {
          throw new NotFoundError('Warehouse not found for stock adjustment');
        }

        if (input.direction === 'in') {
          if (targetWh.warehouseType === 'quarantine_claim') {
            throw new DomainError('Use a Claim or return for Quarantine Stock', 400, 'INVALID_WAREHOUSE');
          }

          return postStockAdjustmentInTx(tx, {
            input, branchId: defaults.branchId, product, warehouseId: targetWh.id, offsetCode, unitId,
          });
        }

        const voucherNo = await nextDocumentNumberTx(tx, input.organizationId, defaults.branchId, 'ADO', input.date);
        const isQuarantineOut = targetWh.warehouseType === 'quarantine_claim';
        const stockCreditAcct = isQuarantineOut ? NOMINAL_CODES.QUARANTINE_STOCK : NOMINAL_CODES.STOCK;
        let excludeLotIds: Set<string> | undefined;

        if (isQuarantineOut) {
          const openClaimLots = await tx
            .select({ quarantineLotId: claims.quarantineLotId })
            .from(claims)
            .where(
              and(
                eq(claims.organizationId, input.organizationId),
                isNotNull(claims.quarantineLotId),
                notInArray(claims.claimStatus, ['settled', 'rejected'])
              )
            );

          excludeLotIds = new Set(openClaimLots.map((c) => c.quarantineLotId).filter((id): id is string => Boolean(id)));
        }

        const { consumed } = await consumeInventoryTx(tx, {
          issueDate: input.date,
          productId: product.id, warehouseId: targetWh.id, qty: input.qty, method: 'fifo',
          serialNumber: input.serialNumber, allowQuarantine: isQuarantineOut, excludeLotIds,
        });

        const journal = await postJournalInTx(tx, {
          organizationId: input.organizationId, branchId: defaults.branchId, actorId: input.actorId,
          voucherType: 'ADO', voucherNo, entryDate: input.date, reference: input.reference ?? voucherNo,
          memo: `Stock Adjustment Out: ${product.name}`,
          lines: consumed.splits.flatMap((split) => [
            { accountCode: offsetCode, description: `${voucherNo} FIFO layer`, debitBaseMinor: split.totalCostMinor, creditBaseMinor: 0n, businessUnitId: unitId, productId: product.id },
            { accountCode: stockCreditAcct, description: `${voucherNo} FIFO layer`, debitBaseMinor: 0n, creditBaseMinor: split.totalCostMinor, businessUnitId: unitId, productId: product.id },
          ]),
        });

        await tx.insert(costLayerConsumptions).values(
          consumed.splits.map((split) => ({
            organizationId: input.organizationId,
            costLayerId: split.layerId,
            consumerType: 'ADO' as const,
            consumerId: journal.id,
            qtyConsumedBase: String(split.qtyConsumed),
            unitTotalCostMinor: split.unitTotalCostMinor,
            totalCostMinor: split.totalCostMinor,
            journalEntryId: journal.id,
          }))
        );

        return {
          voucherNo,
          totalCost: minorToNumber(consumed.totalCostMinor),
          splitCount: consumed.splits.length,
        };
      },
    });

    return { ...result, statusCode, replayed };
  });
}
