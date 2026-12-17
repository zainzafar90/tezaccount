import { toMinor } from '@tezaccount/shared';
import type { CatalogProduct, ProductSearchHit } from './catalog.types';

export interface CatalogEntry {
  product: CatalogProduct;
  name: string;
  codes: string[];
}

export function toCatalogProduct(hit: ProductSearchHit): CatalogProduct {
  const priceMinor = hit.salePriceMinor ?? toMinor(hit.salePrice).toString();

  return {
    id: hit.id,
    code: hit.code,
    sku: hit.sku,
    barcode: hit.barcode ?? null,
    name: hit.name,
    priceMinor,
    itemDiscountBps: Math.min(Math.max(hit.itemDiscountBps ?? 0, 0), 10_000),
    stockOnHand: hit.stockOnHand,
    isService: hit.productType === 'service',
    familyId: hit.familyId ?? null,
    familyName: hit.familyName ?? null,
    optionValues: hit.optionValues ?? null,
  };
}

export function isSellable(hit: ProductSearchHit): boolean {
  return hit.status === 'active'
    && (hit.productType === 'service' || hit.stockOnHand > 0)
    && /^\d+$/.test(hit.salePriceMinor ?? '0');
}

export function mergeCatalogDelta(
  current: readonly CatalogProduct[],
  delta: readonly ProductSearchHit[],
  full: boolean
): CatalogProduct[] {
  const byId = new Map<string, CatalogProduct>();

  if (!full) {
    for (const product of current) {
      byId.set(product.id, product);
    }
  }

  for (const hit of delta) {
    if (isSellable(hit)) {
      byId.set(hit.id, toCatalogProduct(hit));
    } else {
      byId.delete(hit.id);
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    const byCode = a.code.localeCompare(b.code, undefined, { sensitivity: 'base' });

    return byCode !== 0 ? byCode : a.id.localeCompare(b.id);
  });
}

export function buildCatalogIndex(products: readonly CatalogProduct[]): CatalogEntry[] {
  return products.map((product) => ({
    product,
    name: product.name.toLowerCase(),
    codes: [product.barcode, product.code, product.sku]
      .filter((code): code is string => Boolean(code))
      .map((code) => code.toLowerCase()),
  }));
}

export function searchCatalog(index: readonly CatalogEntry[], raw: string, limit = 80): CatalogProduct[] {
  const query = raw.trim().toLowerCase();

  if (!query) {
    return index.slice(0, limit).map((entry) => entry.product);
  }

  const tokens = query.split(/\s+/);
  const exact = index.filter((entry) => entry.codes.includes(query));
  const named = index.filter((entry) => !entry.codes.includes(query) && tokens.every((token) => entry.name.includes(token)));
  const first = tokens[0] ?? '';

  named.sort((a, b) => Number(!a.name.startsWith(first)) - Number(!b.name.startsWith(first)));

  return [...exact, ...named].slice(0, limit).map((entry) => entry.product);
}

export function findByScan(index: readonly CatalogEntry[], scanned: string): CatalogProduct | null {
  const needle = scanned.trim().toLowerCase();

  if (!needle) {
    return null;
  }

  return index.find((entry) => entry.codes.includes(needle))?.product ?? null;
}
