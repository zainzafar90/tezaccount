import { addDaysIso } from '@tezaccount/accounting-core';
import { auditLogs, inventoryCostLayers, stockLots, type products, type TezAccountTx } from '@tezaccount/db';
import { minorStringToBigInt, minorToNumber, toMinor, type StockAdjustmentInput } from '@tezaccount/shared';
import { DomainError } from '../../infra/errors.js';
import { nextDocumentNumberTx } from '../ledger/document-sequence.js';
import { postJournalInTx } from '../ledger/journal-writer.js';
import { NOMINAL_CODES } from '../ledger/nominal-codes.js';

export async function postStockAdjustmentInTx(
  tx: TezAccountTx,
  params: {
    input: StockAdjustmentInput & { organizationId: string; actorId?: string };
    branchId: string;
    product: typeof products.$inferSelect;
    warehouseId: string;
    offsetCode: string;
    unitId?: string;
  }
) {
  const { input, product } = params;
  const voucherNo = await nextDocumentNumberTx(tx, input.organizationId, params.branchId, 'ADI', input.date);
  let unitCostMinor = product.purchaseCostMinor;

  if (input.unitCostMinor !== undefined) {
    unitCostMinor = minorStringToBigInt(input.unitCostMinor);
  } else if (input.unitCostMajor !== undefined) {
    unitCostMinor = toMinor(input.unitCostMajor);
  }

  const qtyScaled = BigInt(Math.max(1, Math.round(input.qty * 10000)));
  const totalCostMinor = (unitCostMinor * qtyScaled + 5000n) / 10000n;
  const warrantyDays = input.supplierWarrantyDays ?? product.defaultSupplierWarrantyDays;

  const [lot] = await tx
    .insert(stockLots)
    .values({
      organizationId: input.organizationId,
      productId: product.id,
      warehouseId: params.warehouseId,
      supplierId: product.preferredSupplierId,
      serialNumber: input.serialNumber,
      lotCode: input.lotCode ?? `ADI-${voucherNo}`,
      receivedDate: input.date,
      shelfExpiryDate: input.shelfExpiryDate ?? null,
      supplierWarrantyUntil: warrantyDays != null ? addDaysIso(input.date, warrantyDays) : null,
      sourceDocType: 'ADI',
      qtyReceivedBase: String(input.qty),
      qtyRemainingBase: String(input.qty),
    })
    .returning();

  if (!lot) {
    throw new DomainError('Failed to create stock lot', 500, 'LOT_INSERT_FAILED');
  }

  const journal = await postJournalInTx(tx, {
    organizationId: input.organizationId,
    branchId: params.branchId,
    actorId: input.actorId,
    voucherType: 'ADI',
    voucherNo,
    entryDate: input.date,
    reference: input.reference ?? voucherNo,
    memo: `Stock Adjustment In: ${product.name}`,
    lines: [
      { accountCode: NOMINAL_CODES.STOCK, description: `${voucherNo} ${product.name}`, debitBaseMinor: totalCostMinor, creditBaseMinor: 0n, businessUnitId: params.unitId, productId: product.id },
      { accountCode: params.offsetCode, description: `${voucherNo} offset`, debitBaseMinor: 0n, creditBaseMinor: totalCostMinor, businessUnitId: params.unitId, productId: product.id },
    ],
  });

  await tx.insert(inventoryCostLayers).values({
    organizationId: input.organizationId,
    productId: product.id,
    warehouseId: params.warehouseId,
    lotId: lot.id,
    layerDate: input.date,
    sourceType: 'ADI',
    sourceId: journal.id,
    qtyInBase: String(input.qty),
    qtyRemainingBase: String(input.qty),
    unitCostMinor,
    remainingCostMinor: totalCostMinor,
  });

  await tx.insert(auditLogs).values({
    organizationId: input.organizationId,
    actorId: input.actorId,
    eventType: 'post',
    entityType: 'stock_adjustment',
    entityId: journal.id,
    diffJson: { voucherNo, direction: 'in', qty: input.qty, totalCost: minorToNumber(totalCostMinor) },
  });

  return { voucherNo, totalCost: minorToNumber(totalCostMinor), splitCount: 1 };
}
