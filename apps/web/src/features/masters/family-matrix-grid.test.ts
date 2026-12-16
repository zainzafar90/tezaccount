import { describe, expect, it } from 'vitest';
import { buildMatrixGridLayout, collectMatrixPicks, mergeMatrixRows } from './family-matrix-grid';
import type { ProductFamilyDto, ProductFamilyMemberDto } from './product-families.queries';

function member(id: string, optionValues: Record<string, string>, extra: Partial<ProductFamilyMemberDto> = {}): ProductFamilyMemberDto {
  return {
    id, code: id.toUpperCase(), sku: id.toUpperCase(), barcode: null, name: id,
    productType: 'stock', categoryId: null, brandId: null, defaultBusinessUnitId: null, baseUomId: 'uom-1',
    salePriceMinor: '150000', salePrice: 1500, purchaseCostMinor: '90000', purchaseCost: 900,
    itemDiscountBps: 0, lowStockThreshold: 0, trackSerials: false, stockOnHand: 10, status: 'active',
    optionValues, ...extra,
  };
}

describe('Product Family Matrix Grid helpers', () => {
  it('supports 1, 2, and 3 custom Option axes and skips archived SKUs', () => {
    const family: ProductFamilyDto = {
      id: 'fam-1', name: 'Solar Battery', updatedAt: '2026-01-01T00:00:00Z',
      memberCount: 3, activeMemberCount: 2, baseUomId: 'uom-1', categoryIds: [],
      options: [
        { name: 'Voltage', values: ['12V', '24V'] },
        { name: 'Capacity', values: ['100Ah', '150Ah'] },
        { name: 'Grade', values: ['Standard', 'Heavy'] },
      ],
      members: [
        member('b1', { Voltage: '12V', Capacity: '100Ah', Grade: 'Standard' }),
        member('b2', { Voltage: '24V', Capacity: '150Ah', Grade: 'Heavy' }, { salePrice: 36000 }),
        member('b3', { Voltage: '12V', Capacity: '150Ah', Grade: 'Standard' }, { status: 'inactive' }),
      ],
    };

    const std = buildMatrixGridLayout(family);

    expect(std?.sliceOption?.name).toBe('Grade');
    expect(std?.activeSlice).toBe('Standard');
    expect(std?.cellFor('12V', '100Ah')?.id).toBe('b1');
    expect(std?.cellFor('12V', '150Ah')).toBeUndefined();
    expect(std?.cellFor('24V', '150Ah')).toBeUndefined();

    const heavy = buildMatrixGridLayout(family, 'Heavy');

    expect(heavy?.activeSlice).toBe('Heavy');
    expect(heavy?.cellFor('24V', '150Ah')?.salePrice).toBe(36000);
  });

  it('collects positive quantities and merges picks into existing lines without blank rows', () => {
    const family: ProductFamilyDto = {
      id: 'fam-2', name: 'Cable', updatedAt: '2026-01-01T00:00:00Z',
      memberCount: 2, activeMemberCount: 2, baseUomId: 'uom-1', categoryIds: [],
      options: [{ name: 'Gauge', values: ['4mm', '6mm'] }],
      members: [
        member('c1', { Gauge: '4mm' }, { salePrice: 250 }),
        member('c2', { Gauge: '6mm' }, { salePrice: 400 }),
      ],
    };
    const picks = collectMatrixPicks(family, { c1: '5', c2: '0' });

    expect(picks).toHaveLength(1);
    expect(picks[0]?.qty).toBe(5);

    const merged = mergeMatrixRows(
      [{ productId: '', qty: '1' }, { productId: 'c1', qty: '2' }],
      collectMatrixPicks(family, { c1: '3', c2: '4' }),
      (pick) => ({ productId: pick.member.id, qty: String(pick.qty) }),
      (row) => !row.productId
    );

    expect(merged).toEqual([
      { productId: 'c1', qty: '5' },
      { productId: 'c2', qty: '4' },
    ]);
  });
});
