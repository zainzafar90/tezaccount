import type { CatalogProduct } from './catalog.types';

export const MAX_CATALOG_QTY = 9_999;

export interface StockSaleRef {
  status: 'pending' | 'syncing' | 'synced' | 'rejected';
  syncedAt?: number;
  lines: ReadonlyArray<{ productId: string; qty: number }>;
}

export function availableStockQty(product: Pick<CatalogProduct, 'isService' | 'stockOnHand'>): number {
  if (product.isService) {
    return MAX_CATALOG_QTY;
  }

  return Math.min(Math.max(0, Math.floor(product.stockOnHand)), MAX_CATALOG_QTY);
}

export function stockCapFor(
  byId: ReadonlyMap<string, Pick<CatalogProduct, 'isService' | 'stockOnHand'>>,
  productId: string
): number | undefined {
  const product = byId.get(productId);

  return product ? availableStockQty(product) : undefined;
}

export function isOutOfStock(product: Pick<CatalogProduct, 'isService' | 'stockOnHand'>): boolean {
  return !product.isService && availableStockQty(product) <= 0;
}

export function canAddMore(product: Pick<CatalogProduct, 'isService' | 'stockOnHand'>, qtyInCart: number): boolean {
  return qtyInCart < availableStockQty(product);
}

export function stockBlockReason(
  product: Pick<CatalogProduct, 'name' | 'isService' | 'stockOnHand'>,
  qtyInCart: number
): string | null {
  if (canAddMore(product, qtyInCart)) {
    return null;
  }

  if (isOutOfStock(product)) {
    return `${product.name} is out of stock`;
  }

  return `Only ${availableStockQty(product)} in stock for ${product.name}`;
}

export function applyLocalSaleStock(
  products: readonly CatalogProduct[],
  sales: readonly StockSaleRef[],
  catalogSavedAt: number
): CatalogProduct[] {
  if (products.length === 0 || sales.length === 0) {
    return [...products];
  }

  const deductedById = new Map<string, number>();

  for (const sale of sales) {
    const unreflected = sale.status === 'pending'
      || sale.status === 'syncing'
      || (sale.status === 'synced' && (sale.syncedAt ?? 0) > catalogSavedAt);

    if (!unreflected) {
      continue;
    }

    for (const line of sale.lines) {
      if (line.qty > 0) {
        deductedById.set(line.productId, (deductedById.get(line.productId) ?? 0) + line.qty);
      }
    }
  }

  if (deductedById.size === 0) {
    return [...products];
  }

  return products.map((product) => {
    const deducted = deductedById.get(product.id);

    if (!deducted || product.isService) {
      return product;
    }

    return { ...product, stockOnHand: Math.max(0, product.stockOnHand - deducted) };
  });
}
