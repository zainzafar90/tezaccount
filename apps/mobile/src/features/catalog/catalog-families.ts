import { isOutOfStock } from './catalog-stock';
import type { CatalogProduct } from './catalog.types';

export interface CatalogFamilyOptionAxis {
  name: string;
  values: string[];
}

export interface CatalogFamilyGroup {
  id: string;
  name: string;
  members: CatalogProduct[];
  minPriceMinor: string;
  maxPriceMinor: string;
  totalStock: number;
  hasAvailable: boolean;
  options: CatalogFamilyOptionAxis[];
}

export type CatalogDisplayItem =
  | { kind: 'family'; key: string; family: CatalogFamilyGroup }
  | { kind: 'product'; key: string; product: CatalogProduct };

function extractAxes(members: readonly CatalogProduct[]): CatalogFamilyOptionAxis[] {
  const byName = new Map<string, Set<string>>();

  for (const member of members) {
    for (const [k, v] of Object.entries(member.optionValues ?? {})) {
      const set = byName.get(k) ?? new Set<string>();

      set.add(v);
      byName.set(k, set);
    }
  }

  return [...byName.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, values]) => ({ name, values: [...values] }));
}

function summarizeGroup(id: string, name: string, members: CatalogProduct[]): CatalogFamilyGroup {
  const ordered = [...members].sort((a, b) => Number(isOutOfStock(a)) - Number(isOutOfStock(b)));
  let min = BigInt(ordered[0]?.priceMinor ?? '0');
  let max = min;
  let totalStock = 0;
  let hasAvailable = false;

  for (const member of ordered) {
    const price = BigInt(member.priceMinor);

    if (price < min) {
      min = price;
    }

    if (price > max) {
      max = price;
    }

    totalStock += member.stockOnHand;

    if (!isOutOfStock(member)) {
      hasAvailable = true;
    }
  }

  return {
    id,
    name,
    members: ordered,
    minPriceMinor: min.toString(),
    maxPriceMinor: max.toString(),
    totalStock,
    hasAvailable,
    options: extractAxes(ordered),
  };
}

function displayItemUnavailable(item: CatalogDisplayItem): boolean {
  return item.kind === 'family' ? !item.family.hasAvailable : isOutOfStock(item.product);
}

export function buildCatalogDisplayItems(products: readonly CatalogProduct[], isSearching: boolean): CatalogDisplayItem[] {
  if (isSearching) {
    return products.map((product) => ({ kind: 'product', key: product.id, product }));
  }

  const membersByFamily = new Map<string, CatalogProduct[]>();

  for (const product of products) {
    if (product.familyId && product.familyName) {
      const list = membersByFamily.get(product.familyId) ?? [];

      list.push(product);
      membersByFamily.set(product.familyId, list);
    }
  }

  const emittedFamilies = new Set<string>();
  const items: CatalogDisplayItem[] = [];

  for (const product of products) {
    const fid = product.familyId;
    const fname = product.familyName;
    const group = fid ? membersByFamily.get(fid) : undefined;

    if (fid && fname && group && group.length >= 2) {
      if (!emittedFamilies.has(fid)) {
        emittedFamilies.add(fid);
        items.push({ kind: 'family', key: `fam:${fid}`, family: summarizeGroup(fid, fname, group) });
      }

      continue;
    }

    items.push({ kind: 'product', key: product.id, product });
  }

  items.sort((a, b) => Number(displayItemUnavailable(a)) - Number(displayItemUnavailable(b)));

  return items;
}

export function findFamilyGroup(items: readonly CatalogDisplayItem[], familyId: string | null): CatalogFamilyGroup | null {
  if (!familyId) {
    return null;
  }

  for (const item of items) {
    if (item.kind === 'family' && item.family.id === familyId) {
      return item.family;
    }
  }

  return null;
}

export function filterFamilyMembers(
  members: readonly CatalogProduct[],
  selected: Readonly<Record<string, string>>
): CatalogProduct[] {
  const entries = Object.entries(selected).filter(([, value]) => Boolean(value));

  if (entries.length === 0) {
    return [...members];
  }

  return members.filter((member) =>
    entries.every(([optName, optVal]) => member.optionValues?.[optName] === optVal)
  );
}

export function familyCartQty(family: CatalogFamilyGroup, qtyById: ReadonlyMap<string, number>): number {
  return family.members.reduce((sum, member) => sum + (qtyById.get(member.id) ?? 0), 0);
}
