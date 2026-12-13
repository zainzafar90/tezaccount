import { describe, expect, it } from 'vitest';
import type { SearchProductHit } from '../masters/masters-search.api';
import { isPosSellable, searchCachedProducts } from './pos-product-search';
import { decideRapidEnter, pickFreshRapidHit, rapidActiveIndex, stepRapidHighlight } from './pos-rapid-search';
import { placeFlyout } from './use-pos-flyout-anchor';

function product(id: string, code: string, extra: Partial<SearchProductHit> = {}): SearchProductHit {
  return { id, code, name: `Item ${code}`, sku: null, productType: 'stock', stockOnHand: 5, salePrice: 100, ...extra } as SearchProductHit;
}

const cable = product('p1', 'CBL-1');
const charger = product('p2', 'CHG-1', { sku: 'chg-sku' });
const fitting = product('s1', 'SRV-FIT', { productType: 'service', stockOnHand: 0 });

describe('decideRapidEnter', () => {
  it('waits instead of committing a highlighted result that belongs to an older query', () => {
    const stale = { term: 'c', items: [cable, charger] };

    expect(decideRapidEnter('chg', stale, { term: 'c', index: 0 })).toEqual({ kind: 'wait' });
    expect(decideRapidEnter('chg', stale, null)).toEqual({ kind: 'wait' });
    expect(decideRapidEnter('chg', null, null)).toEqual({ kind: 'wait' });
  });

  it('commits the highlighted result once the list matches the typed query', () => {
    const fresh = { term: 'c', items: [cable, charger] };

    expect(decideRapidEnter('c', fresh, { term: 'c', index: 1 })).toEqual({ kind: 'commit', product: charger });
  });

  it('prefers an exact code or SKU match when nothing was highlighted', () => {
    expect(decideRapidEnter('CHG-SKU', { term: 'CHG-SKU', items: [cable, charger] }, null)).toEqual({ kind: 'commit', product: charger });
    expect(decideRapidEnter('ite', { term: 'ite', items: [cable, charger] }, null)).toEqual({ kind: 'commit', product: cable });
  });

  it('does nothing for an empty term or an empty fresh list', () => {
    expect(decideRapidEnter('', { term: '', items: [cable] }, null)).toEqual({ kind: 'none' });
    expect(decideRapidEnter('zz', { term: 'zz', items: [] }, null)).toEqual({ kind: 'none' });
  });
});

describe('rapid highlight', () => {
  it('ignores a highlight from another query and wraps arrow steps', () => {
    const results = { term: 'c', items: [cable, charger, fitting] };

    expect(rapidActiveIndex(results, 'c', { term: 'ca', index: 2 })).toBe(0);
    expect(stepRapidHighlight(results, 'c', null, -1)).toEqual({ term: 'c', index: 2 });
    expect(stepRapidHighlight(results, 'c', { term: 'c', index: 2 }, 1)).toEqual({ term: 'c', index: 0 });
  });

  it('picks the exact match from a fresh fetch, else the top result', () => {
    expect(pickFreshRapidHit([cable, charger], 'chg-1')).toBe(charger);
    expect(pickFreshRapidHit([cable, charger], 'item')).toBe(cable);
    expect(pickFreshRapidHit([], 'item')).toBeUndefined();
  });
});

describe('isPosSellable', () => {
  it('keeps active services without stock and drops out-of-stock stocked items', () => {
    expect(isPosSellable(fitting)).toBe(true);
    expect(isPosSellable(cable)).toBe(true);
    expect(isPosSellable(product('p3', 'PNL', { stockOnHand: 0 }))).toBe(false);
    expect(searchCachedProducts([[fitting, product('p3', 'SRV-OUT', { stockOnHand: 0 })]], 'srv', 10)).toEqual([fitting]);
  });
});

describe('placeFlyout', () => {
  it('opens below the search with room, and flips above near the viewport bottom', () => {
    expect(placeFlyout({ top: 100, bottom: 132, left: 40, width: 400 }, 900)).toEqual({ left: 40, width: 400, top: 136, maxHeight: 320 });
    expect(placeFlyout({ top: 800, bottom: 832, left: 40, width: 200 }, 900)).toEqual({ left: 40, width: 320, bottom: 104, maxHeight: 320 });
  });
});
