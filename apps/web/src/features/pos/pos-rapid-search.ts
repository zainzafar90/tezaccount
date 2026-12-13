import type { SearchProductHit } from '../masters/masters-search.api';
import { findExactBarcodeHit } from './pos-product-search';

export interface RapidResults {
  term: string;
  items: SearchProductHit[];
}

export interface RapidHighlight {
  term: string;
  index: number;
}

export type RapidEnterDecision =
  | { kind: 'none' }
  | { kind: 'wait' }
  | { kind: 'commit'; product: SearchProductHit };

export function rapidActiveIndex(results: RapidResults, term: string, highlight: RapidHighlight | null): number {
  if (highlight && highlight.term === results.term && highlight.index < results.items.length) {
    return highlight.index;
  }

  const exact = findExactBarcodeHit(results.items, term);

  return exact ? results.items.indexOf(exact) : 0;
}

/* Never commit a list built for an older query */
export function decideRapidEnter(term: string, results: RapidResults | null, highlight: RapidHighlight | null): RapidEnterDecision {
  if (!term) {
    return { kind: 'none' };
  }

  if (!results || results.term !== term) {
    return { kind: 'wait' };
  }

  const product = results.items[rapidActiveIndex(results, term, highlight)];

  return product ? { kind: 'commit', product } : { kind: 'none' };
}

export function pickFreshRapidHit(items: SearchProductHit[], term: string): SearchProductHit | undefined {
  return findExactBarcodeHit(items, term) ?? items[0];
}

export function stepRapidHighlight(results: RapidResults, term: string, highlight: RapidHighlight | null, delta: 1 | -1): RapidHighlight | null {
  const count = results.items.length;

  if (count === 0) {
    return highlight;
  }

  const current = rapidActiveIndex(results, term, highlight);

  return { term: results.term, index: (current + delta + count) % count };
}
