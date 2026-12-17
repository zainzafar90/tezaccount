import { and, asc, eq, inArray } from 'drizzle-orm';
import { applyLandedCostAllocation, type JournalLineInput } from '@tezaccount/accounting-core';
import { accounts, inventoryCostLayers, landedCosts, products, type TezAccountTx } from '@tezaccount/db';
import { DomainError } from '../../infra/errors.js';
import { nextDocumentNumberTx } from '../ledger/document-sequence.js';
import { postJournalInTx } from '../ledger/journal-writer.js';
import { NOMINAL_CODES } from '../ledger/nominal-codes.js';
import { reverseSubledgerJournalTx } from '../ledger/subledger-reversal.helper.js';
import type { CapitalizableBillFreight } from './supplier-bill-expense.helper.js';

export async function capitalizeBillFreightTx(
  tx: TezAccountTx,
  params: {
    organizationId: string;
    branchId: string;
    billId: string;
    billNumber: string;
    billDate: string;
    supplierId: string;
    shipmentRef?: string | null;
    actorId?: string;
    lotBusinessUnits: Record<string, string | undefined>;
    capitalizableFreight: readonly CapitalizableBillFreight[];
  }
): Promise<string[]> {
  if (params.capitalizableFreight.length === 0) {
    return [];
  }

  const layers = await tx
    .select()
    .from(inventoryCostLayers)
    .where(and(
      eq(inventoryCostLayers.organizationId, params.organizationId),
      eq(inventoryCostLayers.sourceType, 'VI'),
      eq(inventoryCostLayers.sourceId, params.billId)
    ))
    .orderBy(asc(inventoryCostLayers.id));

  if (layers.length === 0) {
    throw new DomainError(
      'Stock product lines are required on the bill to add freight directly into product cost',
      400,
      'CAPITALIZE_REQUIRES_STOCK_LINES'
    );
  }

  const [clearingAcct] = await tx.select().from(accounts)
    .where(and(eq(accounts.organizationId, params.organizationId), eq(accounts.code, NOMINAL_CODES.LANDED_COST_CLEARING))).limit(1);
  const prodRows = await tx.select({ id: products.id, name: products.name, defaultBusinessUnitId: products.defaultBusinessUnitId })
    .from(products)
    .where(and(eq(products.organizationId, params.organizationId), inArray(products.id, [...new Set(layers.map((l) => l.productId))])));

  if (!clearingAcct) {
    throw new DomainError('Landed cost clearing account missing', 500, 'CLEARING_ACCOUNT_MISSING');
  }

  const prodById = new Map(prodRows.map((p) => [p.id, p]));
  const byMethod = new Map<'by_value' | 'by_qty', { total: bigint; notes: string[] }>();

  for (const item of params.capitalizableFreight) {
    const prev = byMethod.get(item.allocationMethod) ?? { total: 0n, notes: [] };

    prev.total += item.amountMinor;
    prev.notes.push(item.description);
    byMethod.set(item.allocationMethod, prev);
  }

  const vouchers: string[] = [];

  for (const [method, group] of byMethod.entries()) {
    const allocated = applyLandedCostAllocation(
      layers.map((l) => ({
        id: l.id, productId: l.productId, warehouseId: l.warehouseId, lotId: l.lotId ?? undefined, layerDate: l.layerDate,
        qtyIn: Number(l.qtyInBase), qtyRemaining: Number(l.qtyRemainingBase), unitCostMinor: l.unitCostMinor,
        originalCostMinor: l.remainingCostMinor ?? undefined, landedCostPerUnitMinor: l.landedCostPerUnitMinor,
        remainingCostMinor: l.remainingCostMinor ?? undefined,
      })),
      group.total,
      method
    );
    const voucherNo = await nextDocumentNumberTx(tx, params.organizationId, params.branchId, 'LND', params.billDate);
    const journalLines: JournalLineInput[] = [];
    const storedAllocations = [];

    for (const alloc of allocated.allocations) {
      const layer = layers.find((l) => l.id === alloc.layerId);

      if (!layer) {
        continue;
      }

      const prod = prodById.get(layer.productId);
      const unitId = (layer.lotId ? params.lotBusinessUnits[layer.lotId] : undefined) ?? prod?.defaultBusinessUnitId ?? undefined;

      layer.landedCostPerUnitMinor += alloc.addedPerUnitMinor;
      layer.remainingCostMinor = (layer.remainingCostMinor ?? 0n) + alloc.inventoryCapitalizedMinor;

      await tx.update(inventoryCostLayers)
        .set({ landedCostPerUnitMinor: layer.landedCostPerUnitMinor, remainingCostMinor: layer.remainingCostMinor })
        .where(eq(inventoryCostLayers.id, layer.id));

      if (alloc.inventoryCapitalizedMinor > 0n) {
        journalLines.push({
          accountCode: NOMINAL_CODES.STOCK,
          description: `${voucherNo} ${params.billNumber} freight (${prod?.name ?? 'SKU'})`,
          debitBaseMinor: alloc.inventoryCapitalizedMinor,
          creditBaseMinor: 0n,
          businessUnitId: unitId,
          productId: layer.productId,
        });
      }

      storedAllocations.push({
        layerId: layer.id, productId: layer.productId, allocatedTotalMinor: alloc.allocatedTotalMinor.toString(),
        addedPerUnitMinor: alloc.addedPerUnitMinor.toString(),
        inventoryCapitalizedMinor: alloc.inventoryCapitalizedMinor.toString(),
        cogsCatchupMinor: '0',
      });
    }

    journalLines.push({
      accountCode: clearingAcct.code,
      description: `${voucherNo} freight allocated from ${params.billNumber}`,
      debitBaseMinor: 0n,
      creditBaseMinor: group.total,
      partyType: 'supplier',
      partyId: params.supplierId,
    });

    const journal = await postJournalInTx(tx, {
      organizationId: params.organizationId, branchId: params.branchId, actorId: params.actorId,
      voucherType: 'LND', voucherNo, entryDate: params.billDate, reference: params.billNumber,
      memo: `Bill Freight ${params.billNumber}: ${group.notes.join(', ')}`.slice(0, 240), lines: journalLines,
    });

    await tx.insert(landedCosts).values({
      organizationId: params.organizationId, voucherNo, reference: params.billNumber,
      shipmentRef: params.shipmentRef?.trim() || null, date: params.billDate, allocationMethod: method,
      totalChargesMinor: group.total, capitalizedMinor: allocated.totalCapitalizedMinor, cogsCatchupMinor: 0n,
      targetCostLayerIds: layers.map((l) => l.id), allocationsJson: storedAllocations,
      creditAccountId: clearingAcct.id, supplierId: params.supplierId, journalEntryId: journal.id,
      notes: group.notes.join('; '), createdBy: params.actorId,
    });
    vouchers.push(voucherNo);
  }

  return vouchers;
}

export async function reverseSameBillLandedCostsTx(
  tx: TezAccountTx,
  params: {
    organizationId: string;
    billNumber: string;
    billDate: string;
    layerIds: readonly string[];
    voidDate: string;
    reason: string;
    actorId?: string;
  }
): Promise<boolean> {
  if (params.layerIds.length === 0) {
    return false;
  }

  const layerSet = new Set(params.layerIds);
  const allLnd = await tx.select().from(landedCosts).where(eq(landedCosts.organizationId, params.organizationId));
  const touching = allLnd.filter((lc) => (lc.targetCostLayerIds ?? []).some((id) => layerSet.has(id)));

  if (touching.length === 0) {
    return false;
  }

  const allSameBill = touching.every(
    (lc) => lc.reference === params.billNumber && lc.date === params.billDate && (lc.targetCostLayerIds ?? []).every((id) => layerSet.has(id))
  );

  if (!allSameBill) {
    throw new DomainError('Cannot void supplier bill with allocated Landed Costs (LND)', 400, 'BILL_HAS_LANDED_COSTS');
  }

  for (const lc of touching) {
    await reverseSubledgerJournalTx(tx, {
      organizationId: params.organizationId, journalEntryId: lc.journalEntryId,
      reversalDate: params.voidDate, reason: params.reason, actorId: params.actorId,
    });
  }

  return true;
}
