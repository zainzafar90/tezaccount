import { and, eq, notInArray } from 'drizzle-orm';
import {
  auditLogs, claims, products, stockLots, warehouses,
  withTenantTx, type TezAccountDb, type TezAccountTx,
} from '@tezaccount/db';
import type { SettleQuarantineLotInput } from '@tezaccount/shared';
import { DomainError, NotFoundError, StateConflictError } from '../../infra/errors.js';
import { runIdempotentTx } from '../../infra/idempotency.js';
import { resolveTenantDefaultsTx } from '../../infra/tenant-context.js';
import { nextDocumentNumberTx } from '../ledger/document-sequence.js';
import { assertDateNotLockedTx } from '../ledger/lock-date.helper.js';
import { loadCreditLotUnitsTx } from '../sales/credit-lot-units.js';
import { toScaledQty } from './claim-validation.js';
import { postQuarantineRmaSettlementTx } from './quarantine-rma-posting.js';
import {
  formatScaledQty, relieveQuarantineLotTx, resolveEffectiveSupplierTx, resolveQuarantineBranchAndWarehouseTx,
} from './quarantine-settlement.helper.js';

export interface SettleQuarantineLotCommand extends SettleQuarantineLotInput {
  organizationId: string;
  actorId?: string;
  idempotencyKey?: string;
}

async function resolveQuarantineLotUnitIdTx(
  tx: TezAccountTx,
  params: { organizationId: string; lot: typeof stockLots.$inferSelect; productDefaultUnitId: string | null; requestedUnitId?: string }
): Promise<string | undefined> {
  if (params.lot.sourceDocType !== 'SC') {
    return params.requestedUnitId ?? params.productDefaultUnitId ?? undefined;
  }

  const units = await loadCreditLotUnitsTx(tx, params.organizationId, [params.lot]);
  const unitId = units.get(params.lot.id);

  if (!unitId) {
    throw new StateConflictError('Cannot identify the Business Unit for this Sales Credit lot', 'AMBIGUOUS_QUARANTINE_UNIT');
  }

  if (params.requestedUnitId && params.requestedUnitId !== unitId) {
    throw new DomainError('Business Unit does not match the Sales Credit lot', 400, 'QUARANTINE_UNIT_MISMATCH');
  }

  return unitId;
}

export async function settleQuarantineLot(db: TezAccountDb, input: SettleQuarantineLotCommand) {
  return withTenantTx(db, input.organizationId, async (tx) => {
    const { result, replayed } = await runIdempotentTx(tx, {
      organizationId: input.organizationId,
      scope: 'quarantine_lot_rma',
      idempotencyKey: input.idempotencyKey,
      requestPayload: {
        replacementSerial: input.replacementSerial,
        lotId: input.lotId, settledDate: input.settledDate, outcome: input.outcome,
        ...(input.supplierId ? { supplierId: input.supplierId } : {}),
        ...(input.businessUnitId ? { businessUnitId: input.businessUnitId } : {}),
        ...(input.qty !== undefined ? { qty: input.qty } : {}),
        notes: input.notes ?? null,
      },
      statusCode: 200,
      execute: async () => {
        await assertDateNotLockedTx(tx, input.organizationId, input.actorId, input.settledDate);

        const defaults = await resolveTenantDefaultsTx(tx, input.organizationId);
        const [lotMeta] = await tx.select().from(stockLots)
          .where(and(eq(stockLots.organizationId, input.organizationId), eq(stockLots.id, input.lotId))).for('update');

        if (!lotMeta) {
          throw new NotFoundError(`Quarantine lot not found: ${input.lotId}`);
        }

        const [wh] = await tx.select({ warehouseType: warehouses.warehouseType }).from(warehouses)
          .where(and(eq(warehouses.organizationId, input.organizationId), eq(warehouses.id, lotMeta.warehouseId))).limit(1);

        if (wh?.warehouseType !== 'quarantine_claim') {
          throw new DomainError('Target lot is not in a quarantine claim warehouse', 400, 'NOT_QUARANTINE_LOT');
        }

        const [openClaim] = await tx.select({ claimNumber: claims.claimNumber }).from(claims)
          .where(and(
            eq(claims.organizationId, input.organizationId), eq(claims.quarantineLotId, lotMeta.id),
            notInArray(claims.claimStatus, ['settled', 'rejected'])
          )).limit(1);

        if (openClaim) {
          throw new StateConflictError(`Quarantine lot is linked to open claim ${openClaim.claimNumber}; settle it via Supplier RMA`, 'CLAIM_LINKED_QUARANTINE_LOT');
        }

        const [product] = await tx.select().from(products)
          .where(and(eq(products.organizationId, input.organizationId), eq(products.id, lotMeta.productId)));

        if (!product) {
          throw new NotFoundError(`Product not found: ${lotMeta.productId}`);
        }

        const effectiveSupplierId = await resolveEffectiveSupplierTx(tx, input.organizationId, input.outcome, input.supplierId, lotMeta.supplierId);
        const businessUnitId = await resolveQuarantineLotUnitIdTx(tx, {
          organizationId: input.organizationId, lot: lotMeta, productDefaultUnitId: product.defaultBusinessUnitId,
          requestedUnitId: input.businessUnitId,
        });
        const relieved = await relieveQuarantineLotTx(tx, {
          settledDate: input.settledDate,
          organizationId: input.organizationId, lotId: lotMeta.id,
          qtyScaled: input.qty !== undefined ? toScaledQty(input.qty) : undefined,
          fallbackUnitCostMinor: product.purchaseCostMinor,
        });

        if (input.supplierId && !lotMeta.supplierId) {
          await tx.update(stockLots).set({ supplierId: effectiveSupplierId })
            .where(and(eq(stockLots.organizationId, input.organizationId), eq(stockLots.id, lotMeta.id)));
        }

        const { branchId, standardWarehouseId } = await resolveQuarantineBranchAndWarehouseTx(
          tx, input.organizationId, lotMeta.warehouseId, defaults.branchId, defaults.mainWarehouseId
        );
        const voucherNo = await nextDocumentNumberTx(tx, input.organizationId, branchId, 'CLM', input.settledDate);
        const qtyBaseStr = formatScaledQty(relieved.relievedQtyScaled);
        const { journal, creditId } = await postQuarantineRmaSettlementTx(tx, {
          organizationId: input.organizationId, actorId: input.actorId, branchId, standardWarehouseId,
          settledDate: input.settledDate, outcome: input.outcome, supplierId: effectiveSupplierId, businessUnitId,
          product, relieved, totalCostMinor: relieved.relievedCostMinor, voucherNo, reference: lotMeta.lotCode,
          memo: input.notes
            ? `Quarantine settlement ${input.outcome} (${lotMeta.lotCode}): ${input.notes}`
            : `Quarantine settlement ${input.outcome} (${lotMeta.lotCode})`,
          debitDescription: `${voucherNo} quarantine ${input.outcome}`,
          clearDescription: `${voucherNo} clear quarantine stock`,
          replacementSerial: input.replacementSerial,
          replacement: {
            lotCode: `RMA-REPL-${voucherNo}`, qtyBase: qtyBaseStr, qtyScaled: relieved.relievedQtyScaled,
            sourceDocId: (journalId) => journalId ?? lotMeta.id,
          },
        });

        await tx.insert(auditLogs).values({
          organizationId: input.organizationId, actorId: input.actorId, eventType: 'post',
          entityType: 'quarantine_lot_rma', entityId: lotMeta.id,
          diffJson: { lotCode: lotMeta.lotCode, voucherNo, outcome: input.outcome, supplierId: effectiveSupplierId, qtyBase: qtyBaseStr, costMinor: relieved.relievedCostMinor.toString(), creditId, journalId: journal?.id ?? null },
        });

        return { lotId: lotMeta.id, lotCode: lotMeta.lotCode, voucherNo, outcome: input.outcome };
      },
    });

    return { ...result, replayed };
  });
}
