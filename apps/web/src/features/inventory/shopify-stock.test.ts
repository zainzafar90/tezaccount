import { describe, expect, it } from 'vitest';
import { parseShopifySnapshot } from './shopify-snapshot';
import { compareShopifyStock, type LocalStock } from './shopify-stock';

const header = 'SKU,Location,On hand (current)\n';
const location = 'Counter A';
const wideHeader = 'SKU,Location,Available (not editable),On hand (current),On hand (new)\n';
const sample = { sku: '007', onHand: '18.0000', code: 'P', name: 'Sample', unit: 'PC' };

function parse(text: string) {
  return parseShopifySnapshot(new TextEncoder().encode(text));
}

function product(sku: string | null, onHand = '2.0000', code = 'PRODUCT'): LocalStock {
  return { sku, onHand, code, name: 'Sample', unit: 'PC' };
}

describe('Shopify Stock Differences', () => {
  it('reads a quoted UTF-8 snapshot, preserving SKU, location, record number and extra columns', () => {
    const snapshot = parse('\uFEFFLocation,Title,Available,SKU\r\n"A, B","Two\nlines",3,"00""7"\r\n');

    expect(snapshot.select('A, B')).toEqual([{ sku: '00"7', location: 'A, B', quantity: '3', basis: 'available', record: 2 }]);
  });

  it.each([
    '', header, 'SKU,Available\na,4', 'SKU,Location,Available,SKU\na,b,1,c',
    header + 'a,b', header + 'a,b,1,2', header + '"a,b,1', header + '"a"b,c,1',
    header + 'a'.repeat(2_097_153),
  ])('rejects malformed or oversized CSV %#', text => {
    expect(() => parse(text)).toThrow();
  });

  it('maps only exact SKUs at the selected Location and subtracts exact base quantities', () => {
    const rows = parse(header + [
      '001,Counter A,2.1', '001,Other,7', 'Aa,Counter A,1.0001', 'A,Counter A,0',
      ' X,Counter A,1', 'X,Counter A,-1', 'Z,Counter A,99999999999999.9999',
    ].join('\n')).select(location) ?? [];
    const result = compareShopifyStock(rows, [
      product('001'), product('Aa', '1.0001'), product('a'), product('X'), product('Z', '99999999999999.9998'),
    ]);

    expect(result.map(r => [r.status, r.difference])).toEqual([
      ['different', '-0.1'], ['matched', '0'], ['unmapped', null], ['unmapped', null],
      ['different', '3'], ['different', '-0.0001'], ['missingSnapshot', null],
    ]);
  });

  it('keeps ambiguous, missing and invalid quantities separate without assuming zero', () => {
    const rows = parse(header + [
      'A,Counter A,8', 'A,Counter A,4', 'B,Counter A,0', ',Counter A,4', 'C,,2',
      'D,Counter A,', 'E,Counter A,1e3', 'F,Counter A,0.00001', 'G,Counter A,"1,000"', 'H,Counter A,0',
    ].join('\n')).select(location) ?? [];
    const result = compareShopifyStock(rows, [
      product('A'), product('B'), product('B', '1', 'OTHER'), product(null), product('H', '0'),
    ]);

    expect(result.map(r => r.status)).toEqual([
      'duplicateSnapshot', 'duplicateSnapshot', 'duplicateProduct', 'missingSku', 'missingLocation',
      'missingQuantity', 'invalidQuantity', 'invalidQuantity', 'invalidQuantity', 'matched', 'missingProductSku',
    ]);
    expect(result.filter(r => r.difference !== null)).toHaveLength(1);
  });
});

describe('Shopify inventory CSV formats', () => {
  it('compares current on hand only and never substitutes Available or a proposed change', () => {
    const snapshot = parse(wideHeader + '007,East,10,18,30\n008,East,1,,4\n009,East,0,Not stocked,10');
    const rows = snapshot.select('East') ?? [];

    expect(snapshot.basis).toBe('onHand');
    expect(compareShopifyStock(rows, [sample])).toMatchObject([
      { quantity: '18', status: 'matched', difference: '0' },
      { status: 'missingQuantity', difference: null },
      { status: 'notStocked', difference: null },
    ]);
  });

  it.each(['Available', 'Available (not editable)'])('treats %s in long format as a different basis', column => {
    const snapshot = parse('SKU,Location,' + column + '\n007,East,10\n007,West,18');

    for (const place of snapshot.locations) {
      const rows = snapshot.select(place) ?? [];

      expect(compareShopifyStock(rows, [sample])).toMatchObject([{ status: 'availableOnly', difference: null }]);
    }
  });

  it('reads the chosen Available column and ignores variant and shipping metadata', () => {
    const snapshot = parse('Handle,Title,Option1 Value,Option 2 Name,SKU,HS Code,COO,East,"West, Main"\n' +
      'sample,"Item, Red",Red,,007,,,13,0\nsecond,Second,,,,,,0,Not stocked');

    expect(snapshot.locations).toEqual(['East', 'West, Main']);
    expect(snapshot.basis).toBe('available');
    expect(compareShopifyStock(snapshot.select('West, Main') ?? [], [sample])).toMatchObject([
      { status: 'availableOnly', quantity: '0', difference: null }, { status: 'missingSku' },
    ]);
    expect(snapshot.select('East')?.[0]?.quantity).toBe('13');
    expect(snapshot.select('missing')).toBeNull();
  });

  it.each([
    'SKU,Location,On hand (new)\n007,East,4',
    'SKU,Location,On hand (current),On hand (current)\n007,East,4,4',
    'SKU,Location,Available,Available (not editable)\n007,East,4,4',
    'Handle,Title,East\nsample,item,4',
    'SKU,East,east\n007,4,4',
    'SKU,On hand (current),On hand (new)\n007,4,4',
  ])('does not silently map ambiguous columns %#', csv => {
    expect(() => parse(csv)).toThrow();
  });

  it('keeps only the selected 3,400 variants from a multi-megabyte file across three Locations', () => {
    const title = 'Cotton'.repeat(35);
    const samples = Array.from({ length: 3400 }, (_, i) =>
      ['East', 'West', 'North'].map(place => [title, i, place, 12, 15, ''].join(',')).join('\n'));
    const csv = 'Title,' + wideHeader + samples.join('\n');

    expect(csv.length).toBeGreaterThan(2 * 1024 * 1024);

    const snapshot = parse(csv);

    expect(snapshot.total).toBe(10_200);
    expect(snapshot.select('East')).toHaveLength(3400);
    expect(snapshot.select('North')?.at(-1)).toMatchObject({ record: 10_201, sku: '3399', quantity: '15' });
  });

  it('limits the selected location independently and counts UTF-8 bytes', () => {
    const many = parse(wideHeader + '007,East,1,1,\n'.repeat(50_001) + '007,West,1,1,');

    expect(many.select('East')).toBeNull();
    expect(many.select('West')).toHaveLength(1);
    expect(() => parse('آ'.repeat(7_500_001))).toThrow('shopify.tooLarge');
  });
});
