import { useMemo } from 'react';
import type { SearchProductHit } from '../masters/masters-search.api';
import { useSyncedMasters } from '../masters/use-synced-masters';
import { MAX_POS_LINE_QTY, type PosCartLine } from './pos-cart-lines';

export type PosStockBlock =
  | { kind: 'out_of_stock'; available: 0 }
  | { kind: 'exceeds_stock'; available: number };

export function availablePosStock(prod: Pick<SearchProductHit, 'productType' | 'stockOnHand'>): number {
  if (prod.productType === 'service') {
    return MAX_POS_LINE_QTY;
  }

  return Math.min(Math.max(0, Math.floor(prod.stockOnHand)), MAX_POS_LINE_QTY);
}

export function isPosOutOfStock(prod: Pick<SearchProductHit, 'productType' | 'stockOnHand'>): boolean {
  return prod.productType !== 'service' && availablePosStock(prod) <= 0;
}

export function posStockBlock(
  prod: Pick<SearchProductHit, 'productType' | 'stockOnHand'>,
  qtyInCart: number,
  addQty = 1
): PosStockBlock | null {
  if (prod.productType === 'service') {
    return null;
  }

  const available = availablePosStock(prod);

  if (available <= 0) {
    return { kind: 'out_of_stock', available: 0 };
  }

  if (qtyInCart + addQty > available) {
    return { kind: 'exceeds_stock', available };
  }

  return null;
}

export function cartLineStockCapHit(
  cart: readonly PosCartLine[],
  maxQtyById: ReadonlyMap<string, number>,
  productId: string,
  targetQty: number
): { name: string; available: number } | null {
  const existing = cart.find((line) => line.productId === productId);
  const maxStock = maxQtyById.get(productId);
  const safe = Math.floor(targetQty);

  if (!existing || maxStock === undefined || safe <= existing.qty || safe <= maxStock) {
    return null;
  }

  return { name: existing.name, available: maxStock };
}

export interface OfflineOrderStockRef {
  failedMessage?: string;
  payload: { lines: ReadonlyArray<{ productId: string; qty: number }> };
}

export function reservedOfflineQtyById(orders: readonly OfflineOrderStockRef[]): ReadonlyMap<string, number> {
  const reserved = new Map<string, number>();

  for (const order of orders) {
    if (order.failedMessage) {
      continue;
    }

    for (const line of order.payload.lines) {
      if (line.qty > 0) {
        reserved.set(line.productId, (reserved.get(line.productId) ?? 0) + line.qty);
      }
    }
  }

  return reserved;
}

export function applyOfflineReservedStock(
  items: readonly SearchProductHit[],
  reservedById?: ReadonlyMap<string, number>
): SearchProductHit[] {
  if (!reservedById || reservedById.size === 0) {
    return [...items];
  }

  return items.map((item) => {
    const reserved = reservedById.get(item.id);

    if (!reserved || item.productType === 'service') {
      return item;
    }

    return { ...item, stockOnHand: Math.max(0, item.stockOnHand - reserved) };
  });
}

export function usePosMaxQtyById(reservedById?: ReadonlyMap<string, number>): ReadonlyMap<string, number> {
  const synced = useSyncedMasters<SearchProductHit>('products', true);

  return useMemo(() => {
    const map = new Map<string, number>();

    if (!synced.ready || synced.capped) {
      return map;
    }

    for (const prod of synced.items) {
      if (prod.productType !== 'service') {
        const reserved = reservedById?.get(prod.id) ?? 0;

        map.set(prod.id, Math.max(0, availablePosStock(prod) - reserved));
      }
    }

    return map;
  }, [synced.ready, synced.capped, synced.items, reservedById]);
}
