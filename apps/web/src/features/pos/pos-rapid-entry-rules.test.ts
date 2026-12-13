import { describe, expect, it } from 'vitest';
import type { PosCartLine } from './pos-cart-panel';
import {
  findRapidEntryIssue,
  parseRapidQty,
  parseRapidRate,
  rapidLineAmountMinor,
  rapidSubtotalMinor,
  rateOverrideFor,
} from './pos-rapid-entry-rules';
import { withRapidDraft } from './use-pos-rapid-drafts';

const cable: PosCartLine = { productId: 'p1', name: 'Cable', unitPrice: 1200, unitPriceMinor: '120000', qty: 2 };
const fitting: PosCartLine = { productId: 's1', name: 'Screen Fitting', unitPrice: 500, unitPriceMinor: '50000', qty: 1 };

describe('parseRapidQty', () => {
  it('accepts whole quantities from 1 to 999', () => {
    expect(parseRapidQty('1')).toBe(1);
    expect(parseRapidQty(' 12 ')).toBe(12);
    expect(parseRapidQty('999')).toBe(999);
  });

  it('rejects empty, zero, negative, NaN, decimals and quantities over the limit', () => {
    for (const bad of ['', ' ', '0', '00', '-1', 'abc', 'NaN', '1.5', '1e2', '1000', '12345']) {
      expect(parseRapidQty(bad), bad).toBeNull();
    }
  });
});

describe('parseRapidRate', () => {
  it('parses exact decimal strings into bigint minor units', () => {
    expect(parseRapidRate('1500')).toBe(150000n);
    expect(parseRapidRate('0.10')).toBe(10n);
    expect(parseRapidRate('1234.5')).toBe(123450n);
  });

  it('rejects empty, zero, negative, NaN, commas and more than 2 decimals', () => {
    for (const bad of ['', '0', '0.00', '-5', 'abc', 'NaN', '1,500', '1.005', '.5', '1e3']) {
      expect(parseRapidRate(bad), bad).toBeNull();
    }
  });
});

describe('rateOverrideFor', () => {
  it('stores a different rate as an override and drops one equal to the list rate', () => {
    expect(rateOverrideFor(cable, 150000n)).toBe('150000');
    expect(rateOverrideFor(cable, 120000n)).toBeUndefined();
    expect(rateOverrideFor({ ...cable, unitPriceMinor: undefined }, 120000n)).toBeUndefined();
  });
});

describe('rapid line amounts', () => {
  it('multiplies qty by the manual rate when present, in exact minor units', () => {
    expect(rapidLineAmountMinor(cable)).toBe(240000n);
    expect(rapidLineAmountMinor({ ...cable, qty: 3, rateOverrideMinor: '33333' })).toBe(99999n);
    expect(rapidSubtotalMinor([cable, fitting])).toBe(290000n);
  });
});

describe('findRapidEntryIssue', () => {
  it('passes when nothing is typed and drafts are valid', () => {
    const drafts = withRapidDraft({}, 'p1', 'qty', '4');

    expect(findRapidEntryIssue('', [cable, fitting], drafts)).toBeNull();
    expect(findRapidEntryIssue('   ', [cable], {})).toBeNull();
  });

  it('blocks an uncommitted search, including a lone multiplier', () => {
    expect(findRapidEntryIssue('cab', [cable], {})).toEqual({ kind: 'search' });
    expect(findRapidEntryIssue('3*', [], {})).toEqual({ kind: 'search' });
  });

  it('points at the first invalid qty or rate cell in row order before the search', () => {
    const drafts = withRapidDraft(withRapidDraft({}, 's1', 'qty', '0'), 'p1', 'rate', '');

    expect(findRapidEntryIssue('cab', [cable, fitting], drafts)).toEqual({ kind: 'rate', productId: 'p1' });
    expect(findRapidEntryIssue('', [fitting, cable], drafts)).toEqual({ kind: 'qty', productId: 's1' });
  });

  it('ignores drafts left behind by removed lines', () => {
    expect(findRapidEntryIssue('', [cable], withRapidDraft({}, 'gone', 'qty', ''))).toBeNull();
  });

  it('clears a cell draft without touching the other cell', () => {
    const both = withRapidDraft(withRapidDraft({}, 'p1', 'qty', '0'), 'p1', 'rate', '10');

    expect(withRapidDraft(both, 'p1', 'qty', undefined)).toEqual({ p1: { rate: '10' } });
  });
});
