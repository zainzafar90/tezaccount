import { describe, expect, it } from 'vitest';
import { buildCatalogDisplayItems, familyCartQty, filterFamilyMembers, findFamilyGroup } from './catalog-families';
import type { CatalogProduct } from './catalog.types';

function sku(id: string, name: string, extra: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id, code: id.toUpperCase(), sku: id.toUpperCase(), barcode: null, name,
    priceMinor: '150000', itemDiscountBps: 0, stockOnHand: 5, isService: false, ...extra,
  };
}

describe('Mobile catalog Product Family grouping', () => {
  const members = [
    sku('b1', 'Tubular Battery — 12V / 100Ah', {
      priceMinor: '2400000', stockOnHand: 4, familyId: 'fam-bat', familyName: 'Tubular Battery',
      optionValues: { Voltage: '12V', Capacity: '100Ah' },
    }),
    sku('b2', 'Tubular Battery — 24V / 150Ah', {
      priceMinor: '3600000', stockOnHand: 6, familyId: 'fam-bat', familyName: 'Tubular Battery',
      optionValues: { Voltage: '24V', Capacity: '150Ah' },
    }),
    sku('solo', 'Inverter Cable', { priceMinor: '85000', stockOnHand: 12 }),
  ];

  it('groups multi-SKU families while browsing and flattens during active search', () => {
    const browse = buildCatalogDisplayItems(members, false);

    expect(browse).toHaveLength(2);
    expect(browse[0]?.kind).toBe('family');
    expect(browse[1]?.kind).toBe('product');

    if (browse[0]?.kind === 'family') {
      expect(browse[0].family.name).toBe('Tubular Battery');
      expect(browse[0].family.minPriceMinor).toBe('2400000');
      expect(browse[0].family.maxPriceMinor).toBe('3600000');
      expect(browse[0].family.totalStock).toBe(10);
      expect(browse[0].family.options).toEqual([
        { name: 'Capacity', values: ['100Ah', '150Ah'] },
        { name: 'Voltage', values: ['12V', '24V'] },
      ]);
      expect(familyCartQty(browse[0].family, new Map([['b1', 2], ['b2', 1]]))).toBe(3);
    }

    const searching = buildCatalogDisplayItems(members, true);

    expect(searching.every((item) => item.kind === 'product')).toBe(true);
    expect(searching).toHaveLength(3);
  });

  it('filters family members by custom Option chips', () => {
    const familyOnly = members.slice(0, 2);

    expect(filterFamilyMembers(familyOnly, { Voltage: '24V' }).map((m) => m.id)).toEqual(['b2']);
    expect(filterFamilyMembers(familyOnly, { Voltage: '12V', Capacity: '150Ah' })).toEqual([]);
    expect(filterFamilyMembers(familyOnly, {}).map((m) => m.id)).toEqual(['b1', 'b2']);
  });

  it('keeps zero-stock family variants intact, puts in-stock variants first, and resolves live families by id', () => {
    const mixed = [
      sku('f0a', 'Screen Guard — S', { stockOnHand: 0, familyId: 'fam-empty', familyName: 'Screen Guard', optionValues: { Size: 'S' } }),
      sku('f0b', 'Screen Guard — M', { stockOnHand: 0, familyId: 'fam-empty', familyName: 'Screen Guard', optionValues: { Size: 'M' } }),
      sku('m1', 'Case — Black', { stockOnHand: 0, familyId: 'fam-case', familyName: 'Phone Case', optionValues: { Color: 'Black' } }),
      sku('m2', 'Case — Clear', { stockOnHand: 3, familyId: 'fam-case', familyName: 'Phone Case', optionValues: { Color: 'Clear' } }),
    ];
    const items = buildCatalogDisplayItems(mixed, false);

    expect(items.map((it) => it.key)).toEqual(['fam:fam-case', 'fam:fam-empty']);

    const caseFam = findFamilyGroup(items, 'fam-case');
    const emptyFam = findFamilyGroup(items, 'fam-empty');

    expect(caseFam?.hasAvailable).toBe(true);
    expect(caseFam?.members.map((m) => m.id)).toEqual(['m2', 'm1']);
    expect(emptyFam?.hasAvailable).toBe(false);
    expect(emptyFam?.totalStock).toBe(0);
    expect(findFamilyGroup(items, 'missing')).toBeNull();
  });
});
