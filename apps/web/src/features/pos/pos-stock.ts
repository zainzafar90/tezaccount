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

export function usePosMaxQtyById(): ReadonlyMap<string, number> {
  const synced = useSyncedMasters<SearchProductHit>('products', true);

  return useMemo(() => {
    const map = new Map<string, number>();

    if (!synced.ready || synced.capped) {
      return map;
    }

    for (const prod of synced.items) {
      if (prod.productType !== 'service') {
        map.set(prod.id, availablePosStock(prod));
      }
    }

    return map;
  }, [synced.ready, synced.capped, synced.items]);
}
