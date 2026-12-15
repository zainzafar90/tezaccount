import { resolveOrgBaseCurrencyTx } from '../fx/fx-context.helper.js';
import { and, eq, inArray } from 'drizzle-orm';
import {
  computeAssemblyCostBreakdown, explodeBomLeafComponents,
  type BomGraphNode,
  type JournalLineInput,
} from '@tezaccount/accounting-core';
import { boms, products, warehouses, withTenantTx, type TezAccountDb, type TezAccountTx } from '@tezaccount/db';
import { mulQtyMinor, toMinor, type RunAssemblyJobInput } from '@tezaccount/shared';
import { DomainError, ForbiddenError, NotFoundError } from '../../infra/errors.js';
import { runIdempotentTx } from '../../infra/idempotency.js';
import { assertPermissionOrRole, resolveTenantDefaultsTx, todayIsoDate } from '../../infra/tenant-context.js';
import { isCostHiddenForActorTx, type CostActorContext } from '../pdf/pdf-access.helper.js';
import { consumeInventoryTx } from '../inventory/lot-consumption.js';
import { nextDocumentNumberTx } from '../ledger/document-sequence.js';
import { assertActiveBusinessUnitsTx } from '../ledger/journal-dimensions.js';
import { postJournalInTx } from '../ledger/journal-writer.js';
import { NOMINAL_CODES } from '../ledger/nominal-codes.js';
import { persistAssemblyOutputTx } from './assembly-persistence.js';

type AssemblyActor = CostActorContext & { actorId: string };

async function assemblyCostAccessTx(tx: TezAccountTx, organizationId: string, actor: AssemblyActor, payload: RunAssemblyJobInput) {
  if (payload.jobDate > todayIsoDate()) {
    throw new DomainError('Completion date cannot be in the future', 400, 'INVALID_JOB_DATE');
  }

  const { actorId, actorRole, permissions, hideCostAndMargin, isOrgAdmin } = actor;
  const hidden = await isCostHiddenForActorTx(tx, organizationId, actorId, actorRole, permissions, hideCostAndMargin);

  if (payload.laborCostMajorOverride !== undefined || payload.overheadCostMajorOverride !== undefined) {
    assertPermissionOrRole(permissions, isOrgAdmin, actorRole, 'boms', 'add', 'owner', 'manager');

    if (hidden) {
      throw new ForbiddenError('Cost visibility is required to override Assembly costs');
    }
  }

  return hidden;
}

export async function runAssemblyJob(
  db: TezAccountDb,
  input: RunAssemblyJobInput & { organizationId: string; actor: AssemblyActor; idempotencyKey?: string }
) {
  return withTenantTx(db, input.organizationId, async (tx) => {
    const { organizationId, actor, idempotencyKey, ...payload } = input;
    const { actorId } = actor;
    const hideCost = await assemblyCostAccessTx(tx, organizationId, actor, payload);
    const { result, replayed } = await runIdempotentTx(tx, {
      organizationId, scope: 'POST:/api/manufacturing/assembly-jobs', idempotencyKey, requestPayload: payload, statusCode: 201,
      execute: async () => {
        const [defaults, allBoms] = await Promise.all([
          resolveTenantDefaultsTx(tx, organizationId),
          tx.select().from(boms).where(and(eq(boms.organizationId, organizationId), eq(boms.status, 'active'))),
        ]);
        const targetBom = allBoms.find((b) => b.id === payload.bomId);

        if (!targetBom) {
          throw new NotFoundError('Active BOM not found');
        }

        const warehouseId = payload.warehouseId ?? defaults.mainWarehouseId;
        const [wh] = await tx
          .select()
          .from(warehouses)
          .where(and(eq(warehouses.id, warehouseId), eq(warehouses.organizationId, organizationId)))
          .limit(1);

        if (!wh || wh.status !== 'active' || wh.warehouseType === 'quarantine_claim') {
          throw new DomainError('Assembly requires an active non-quarantine warehouse', 400, 'INVALID_WAREHOUSE');
        }

        const bomMap = new Map<string, BomGraphNode>(
          allBoms.map((b) => [
            b.id,
            { id: b.id, finishedProductId: b.finishedProductId, yieldQtyBase: Number(b.yieldQtyBase), components: b.componentsJson },
          ])
        );
        const totalInputTarget = payload.qtyProduced + (payload.actualWastageQty ?? 0);
        const leafRequirements = explodeBomLeafComponents(targetBom.id, bomMap, totalInputTarget).sort((a, b) =>
          a.productId.localeCompare(b.productId)
        );
        const allProductIds = [...new Set([targetBom.finishedProductId, ...leafRequirements.map((r) => r.productId)])];
        const prodRows = await tx
          .select()
          .from(products)
          .where(and(eq(products.organizationId, organizationId), inArray(products.id, allProductIds)));
        const prodById = new Map(prodRows.map((p) => [p.id, p]));
        const fgProduct = prodById.get(targetBom.finishedProductId);

        if (!fgProduct) {
          throw new NotFoundError('Finished product not found');
        }

        const fgUnitId = payload.businessUnitId ?? fgProduct.defaultBusinessUnitId ?? undefined;
        const jobUnitIds = [fgUnitId, ...leafRequirements.map((r) => payload.businessUnitId ?? prodById.get(r.productId)?.defaultBusinessUnitId ?? fgUnitId)];

        await assertActiveBusinessUnitsTx(tx, organizationId, jobUnitIds);

        const jobNumber = await nextDocumentNumberTx(tx, organizationId, defaults.branchId, 'ASM', payload.jobDate);
        const consumedSummary: Array<{ productId: string; qtyBase: number; totalCostMinor: string }> = [];
        const allSplits: Array<{ layerId: string; qtyConsumed: number; unitTotalCostMinor: bigint; totalCostMinor: bigint }> = [];
        const journalLines: JournalLineInput[] = [];
        let materialCostMinor = 0n;

        for (const req of leafRequirements) {
          const compProd = prodById.get(req.productId);

          if (!compProd) {
            throw new NotFoundError(`Component product not found: ${req.productId}`);
          }

          const method = compProd.trackShelfExpiry || compProd.warrantyCapPolicy === 'capped_by_supplier' ? 'fefo' : 'fifo';
          const { consumed } = await consumeInventoryTx(tx, {
            productId: compProd.id, warehouseId: wh.id, qty: req.qtyBase, method, issueDate: payload.jobDate,
          });

          materialCostMinor += consumed.totalCostMinor;
          consumedSummary.push({ productId: compProd.id, qtyBase: req.qtyBase, totalCostMinor: consumed.totalCostMinor.toString() });

          allSplits.push(...consumed.splits);

          if (consumed.totalCostMinor > 0n) {
            journalLines.push({
              accountCode: NOMINAL_CODES.STOCK,
              description: `${jobNumber} consume ${compProd.name}`,
              debitBaseMinor: 0n, creditBaseMinor: consumed.totalCostMinor,
              businessUnitId: payload.businessUnitId ?? compProd.defaultBusinessUnitId ?? fgUnitId, projectId: payload.projectId,
              productId: compProd.id,
            });
          }
        }

        const batchScale = payload.qtyProduced / Math.max(0.0001, Number(targetBom.yieldQtyBase));
        const { baseDigits } = await resolveOrgBaseCurrencyTx(tx, organizationId);
        const laborCostMinor =
          payload.laborCostMajorOverride !== undefined
            ? toMinor(payload.laborCostMajorOverride, baseDigits)
            : mulQtyMinor(batchScale, targetBom.laborCostMinor);
        const overheadCostMinor =
          payload.overheadCostMajorOverride !== undefined
            ? toMinor(payload.overheadCostMajorOverride, baseDigits)
            : mulQtyMinor(batchScale, targetBom.overheadCostMinor);
        const cost = computeAssemblyCostBreakdown({
          qtyProducedBase: payload.qtyProduced, actualWastageQtyBase: payload.actualWastageQty ?? 0,
          expectedWastageBps: targetBom.expectedWastageBps, materialCostMinor, laborCostMinor, overheadCostMinor,
        });

        const fgLine = (accountCode: string, label: string, debitBaseMinor: bigint, creditBaseMinor: bigint): JournalLineInput => ({
          accountCode, description: `${jobNumber} ${label}`, debitBaseMinor, creditBaseMinor,
          businessUnitId: fgUnitId, projectId: payload.projectId, productId: fgProduct.id,
        });

        journalLines.unshift(fgLine(NOMINAL_CODES.STOCK, `produce ${fgProduct.name}`, cost.totalFinishedCostMinor, 0n));

        if (cost.abnormalWastageLossMinor > 0n) {
          journalLines.push(fgLine(NOMINAL_CODES.MFG_WASTAGE_LOSS, 'abnormal wastage', cost.abnormalWastageLossMinor, 0n));
        }

        if (laborCostMinor + overheadCostMinor > 0n) {
          const applied = laborCostMinor + overheadCostMinor;

          journalLines.push({ ...fgLine(NOMINAL_CODES.MFG_OVERHEAD_APPLIED, 'applied labor and overhead', 0n, applied), productId: undefined });
        }

        const journal = await postJournalInTx(tx, {
          organizationId, branchId: defaults.branchId, actorId, voucherType: 'ASM', voucherNo: jobNumber,
          entryDate: payload.jobDate, reference: targetBom.code,
          memo: payload.notes ?? `Assembly ${jobNumber} (${fgProduct.name})`,
          lines: journalLines,
        });

        return persistAssemblyOutputTx(tx, {
          ...payload, ...cost, baseDigits, organizationId, branchId: defaults.branchId, actorId, jobNumber,
          bomId: targetBom.id, finishedProductId: fgProduct.id, warehouseId: wh.id, businessUnitId: fgUnitId,
          actualWastageQty: payload.actualWastageQty ?? 0, journalId: journal.id,
          materialCostMinor, laborCostMinor, overheadCostMinor, consumedSummary, allSplits,
        });
      },
    });

    const assemblyJob = hideCost ? { ...result, totalCost: 0, unitCost: 0, wastageLoss: 0 } : result;

    return { assemblyJob, replayed };
  });
}
