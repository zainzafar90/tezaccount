import { describe, expect, it } from 'vitest';
import {
  applyFamilyOptionEdit, buildFamilyCodePrefix, buildMemberCode, buildMemberName,
  buildOptionMatrix, canonicalizeOptionValues, MAX_FAMILY_COMBINATIONS,
  normalizeFamilyOptions, optionValuesKey,
} from '@tezaccount/shared';
import { buttonClasses } from '../../components/ui/button';

describe('Product Family pure core', () => {
  it('validates and normalizes options while rejecting duplicates and overflow', () => {
    const ok = normalizeFamilyOptions([
      { name: ' Color ', values: [' Red ', 'Blue'] },
      { name: 'Size', values: ['S', 'XL'] },
    ]);

    expect(ok).toEqual({
      ok: true,
      value: [
        { name: 'Color', values: ['Red', 'Blue'] },
        { name: 'Size', values: ['S', 'XL'] },
      ],
    });
    expect(normalizeFamilyOptions([]).ok).toBe(false);
    expect(normalizeFamilyOptions([
      { name: 'Color', values: ['Red'] },
      { name: 'color', values: ['Blue'] },
    ]).ok).toBe(false);
    expect(normalizeFamilyOptions([
      { name: 'Size', values: ['M', 'm'] },
    ]).ok).toBe(false);
  });

  it('canonicalizes option values case-insensitively and sorts keys deterministically', () => {
    const options = [
      { name: 'Color', values: ['Red', 'Blue'] },
      { name: 'Size', values: ['S', 'XL'] },
    ];
    const first = canonicalizeOptionValues(options, { size: 'xl', COLOR: 'red' });
    const second = canonicalizeOptionValues(options, { Color: 'Red', Size: 'XL' });

    expect(first).toEqual({ ok: true, value: { Color: 'Red', Size: 'XL' } });
    expect(second).toEqual(first);

    if (first.ok && second.ok) {
      expect(optionValuesKey(first.value)).toBe(optionValuesKey(second.value));
    }

    expect(canonicalizeOptionValues(options, { Color: 'Red' }).ok).toBe(false);
    expect(canonicalizeOptionValues(options, { Color: 'Green', Size: 'XL' }).ok).toBe(false);
  });

  it('builds Cartesian matrix, enforces combination cap, and caps SKU codes to 64 chars', () => {
    const options = [
      { name: 'Color', values: ['Red', 'Blue'] },
      { name: 'Size', values: ['S', 'M', 'XL'] },
    ];
    const preview = buildOptionMatrix(options);

    expect(preview.exceedsLimit).toBe(false);
    expect(preview.totalCount).toBe(6);
    expect(preview.combinations[0]).toEqual({ Color: 'Red', Size: 'S' });
    expect(preview.combinations[5]).toEqual({ Color: 'Blue', Size: 'XL' });

    const huge = buildOptionMatrix([
      { name: 'A', values: Array.from({ length: 15 }, (_, i) => `A${i}`) },
      { name: 'B', values: Array.from({ length: 10 }, (_, i) => `B${i}`) },
    ]);

    expect(huge.exceedsLimit).toBe(true);
    expect(huge.totalCount).toBe(150);
    expect(huge.totalCount).toBeGreaterThan(MAX_FAMILY_COMBINATIONS);
    expect(buildFamilyCodePrefix('Cotton Polo')).toBe('COTTON-POLO');
    expect(buildMemberCode('POLO', options, { Color: 'Red', Size: 'XL' })).toBe('POLO-RED-XL');
    expect(buildMemberName('Cotton Polo', options, { Color: 'Red', Size: 'XL' })).toBe('Cotton Polo — Red / XL');

    const longOpts = [
      { name: 'Series', values: ['VeryLongSeriesIdentifierValue'] },
      { name: 'Edition', values: ['UltraExtendedCollectorEdition'] },
      { name: 'Finish', values: ['BrushedTitaniumMatteSpecial'] },
    ];
    const longCode = buildMemberCode('SUPER-LONG-PRODUCT-FAMILY-PREFIX', longOpts, {
      Series: 'VeryLongSeriesIdentifierValue',
      Edition: 'UltraExtendedCollectorEdition',
      Finish: 'BrushedTitaniumMatteSpecial',
    });

    expect(longCode.length).toBeLessThanOrEqual(64);
  });

  it('applies option renames, axis additions with backfill, and collision-checked removals', () => {
    const options = [
      { name: 'Color', values: ['Red', 'Blue'] },
      { name: 'Size', values: ['S', 'XL'] },
    ];
    const members = [
      { id: 'm1', optionValues: { Color: 'Red', Size: 'S' } },
      { id: 'm2', optionValues: { Color: 'Red', Size: 'XL' } },
    ];

    const renamed = applyFamilyOptionEdit(options, members, {
      action: 'rename_value', optionName: 'Color', fromValue: 'Red', toValue: 'Crimson',
    });

    expect(renamed.ok).toBe(true);

    if (renamed.ok) {
      expect(renamed.value.members[0]?.optionValues).toEqual({ Color: 'Crimson', Size: 'S' });
    }

    const added = applyFamilyOptionEdit(options, members, {
      action: 'add_option', optionName: 'Fit', values: ['Regular', 'Slim'], defaultValue: 'Regular',
    });

    expect(added.ok).toBe(true);

    if (added.ok) {
      expect(added.value.members.every((m) => m.optionValues.Fit === 'Regular')).toBe(true);
    }

    const collision = applyFamilyOptionEdit(options, members, { action: 'remove_option', optionName: 'Size' });

    expect(collision.ok).toBe(false);

    const safeRemove = applyFamilyOptionEdit(options, members, { action: 'remove_option', optionName: 'Color' });

    expect(safeRemove.ok).toBe(true);

    if (safeRemove.ok) {
      expect(safeRemove.value.members.map((m) => m.optionValues)).toEqual([{ Size: 'S' }, { Size: 'XL' }]);
    }
  });
});

describe('Web Button typography', () => {
  it('uses font-semibold in base button classes', () => {
    expect(buttonClasses('primary', 'sm')).toContain('font-semibold');
    expect(buttonClasses('outline', 'md')).not.toContain('font-medium');
  });
});
