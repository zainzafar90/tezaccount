import { and, eq, inArray } from 'drizzle-orm';
import { computeEffectiveSaleWarranty, type LayerConsumptionSplit } from '@tezaccount/accounting-core';
import { products, stockLots, type TezAccountTx } from '@tezaccount/db';
import type { MinorUnits, WarrantyCapPolicy } from '@tezaccount/shared';
import { DomainError } from '../../infra/errors.js';
import { consumeInventoryTx } from '../inventory/lot-consumption.js';

export interface PreConsumedStockLine {
  lotId: string | null;
  totalCostMinor: MinorUnits;
  consumptionIds?: string[];
  splits: LayerConsumptionSplit[];
}

export interface ConsumedInvoiceLineStock {
  cogsMinor: MinorUnits;
  splits: LayerConsumptionSplit[];
  chosenLotId: string | null;
  chosenLot: typeof stockLots.$inferSelect | null;
  alreadyRecordedConsumption: boolean;
}

export async function consumeInvoiceLineStockTx(
  tx: TezAccountTx,
  params: {
    organizationId: string; warehouseId: string; invoiceDate: string; product: typeof products.$inferSelect;
    consumeQtyBase: number; pinnedLotId?: string; serialNumber?: string; preConsumed?: PreConsumedStockLine;
  }
): Promise<ConsumedInvoiceLineStock> {
  if (params.product.productType === 'service') {
    return { cogsMinor: 0n, splits: [], chosenLotId: null, chosenLot: null, alreadyRecordedConsumption: true };
  }

  if (params.preConsumed) {
    const preQty = params.preConsumed.splits.reduce((s, sp) => s + sp.qtyConsumed, 0);

    if (Math.abs(preQty - params.consumeQtyBase) > 0.0001) {
      throw new DomainError('Dispatched GDN quantity does not match invoiced line quantity', 400, 'GDN_QTY_MISMATCH');
    }

    let chosenLot: typeof stockLots.$inferSelect | null = null;

    if (params.preConsumed.lotId) {
      const [lot] = await tx.select().from(stockLots)
        .where(and(eq(stockLots.id, params.preConsumed.lotId), eq(stockLots.organizationId, params.organizationId)))
        .limit(1);

      if (lot?.serialNumber && (preQty !== 1 || (params.serialNumber && params.serialNumber.toLowerCase() !== lot.serialNumber.toLowerCase()))) {
        throw new DomainError('Serial must match the dispatch', 400, 'GDN_SERIAL_MISMATCH');
      }

      chosenLot = lot ?? null;
    }

    return {
      cogsMinor: params.preConsumed.totalCostMinor, splits: params.preConsumed.splits, chosenLotId: params.preConsumed.lotId,
      chosenLot, alreadyRecordedConsumption: true,
    };
  }

  const method = params.product.trackShelfExpiry || params.product.warrantyCapPolicy === 'capped_by_supplier' ? 'fefo' : 'fifo';
  const stockRes = await consumeInventoryTx(tx, {
    productId: params.product.id, warehouseId: params.warehouseId, qty: params.consumeQtyBase, singleSerialLine: true, method,
    pinnedLotId: params.pinnedLotId, serialNumber: params.serialNumber, issueDate: params.invoiceDate, excludeExpired: true,
  });

  return {
    cogsMinor: stockRes.consumed.totalCostMinor, splits: stockRes.consumed.splits, chosenLotId: stockRes.chosenLotId,
    chosenLot: stockRes.chosenLot, alreadyRecordedConsumption: false,
  };
}

export interface SplitWarrantySnapshot {
  claimExpiresAt: string | null; lotSupplierWarrantyUntil: string | null;
}

export async function computeSplitWarrantiesTx(
  tx: TezAccountTx,
  params: {
    organizationId: string; invoiceDate: string; product: typeof products.$inferSelect;
    splits: LayerConsumptionSplit[]; customerWarrantyDaysOverride?: number;
  }
): Promise<SplitWarrantySnapshot[]> {
  if (params.splits.length === 0) {
    return [];
  }

  const lotIds = [...new Set(params.splits.map((s) => s.lotId).filter((id): id is string => Boolean(id)))];
  const lots = lotIds.length > 0
    ? await tx.select().from(stockLots)
        .where(and(eq(stockLots.organizationId, params.organizationId), inArray(stockLots.id, lotIds)))
    : [];
  const lotById = new Map(lots.map((l) => [l.id, l]));
  const policy = {
    warrantyCapPolicy: params.product.warrantyCapPolicy as WarrantyCapPolicy,
    defaultCustomerWarrantyDays: params.product.defaultCustomerWarrantyDays,
    supplierWarrantyBufferDays: params.product.supplierWarrantyBufferDays,
  };

  return params.splits.map((sp) => {
    const lot = sp.lotId ? lotById.get(sp.lotId) : undefined;
    const clocks = lot
      ? { lotId: lot.id, lotCode: lot.lotCode, receivedDate: lot.receivedDate, shelfExpiryDate: lot.shelfExpiryDate, supplierWarrantyUntil: lot.supplierWarrantyUntil }
      : null;
    const w = computeEffectiveSaleWarranty(params.invoiceDate, policy, clocks, params.customerWarrantyDaysOverride);

    return { claimExpiresAt: w.claimExpiresAt, lotSupplierWarrantyUntil: lot?.supplierWarrantyUntil ?? null };
  });
}
