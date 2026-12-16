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
  let min = BigInt(members[0]?.priceMinor ?? '0');
  let max = min;
  let totalStock = 0;

  for (const member of members) {
    const price = BigInt(member.priceMinor);

    if (price < min) {
      min = price;
    }

    if (price > max) {
      max = price;
    }

    totalStock += member.stockOnHand;
  }

  return {
    id,
    name,
    members,
    minPriceMinor: min.toString(),
    maxPriceMinor: max.toString(),
    totalStock,
    options: extractAxes(members),
  };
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

  return items;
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
