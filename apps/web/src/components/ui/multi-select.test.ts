import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { parseCsvValues } from '../../app/url-list-param';
import { changeAppLocale } from '../../i18n';
import { toggleOption } from './async-multi-select';
import { clampActiveIndex, nextListboxIndex, scrollListboxOption, stepActiveIndex } from './listbox-keys';
import { summarizeSelection, toggleValue } from './multi-select';
import { MultiSelectOptionRow, MultiSelectSelectedChips } from './multi-select-chrome';

const OPTIONS = [
  { value: 'a', label: 'Batteries' },
  { value: 'b', label: 'Panels' },
];
const count = (n: number) => `${n} categories`;

describe('summarizeSelection', () => {
  it('shows all, one name, or a count', () => {
    expect(summarizeSelection([], OPTIONS, 'All Categories', count)).toBe('All Categories');
    expect(summarizeSelection(['b'], OPTIONS, 'All Categories', count)).toBe('Panels');
    expect(summarizeSelection(['a', 'b'], OPTIONS, 'All Categories', count)).toBe('2 categories');
  });
});

describe('toggleOption and toggleValue', () => {
  it('adds a missing option and removes a present one', () => {
    const a = { value: 'a', label: 'A' };
    const b = { value: 'b', label: 'B' };

    expect(toggleOption([a], b)).toEqual([a, b]);
    expect(toggleOption([a, b], a)).toEqual([b]);
    expect(toggleValue(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleValue(['a', 'b'], 'a')).toEqual(['b']);
  });
});

describe('parseCsvValues', () => {
  it('deduplicates values, drops all/empty tokens, and respects allowlists', () => {
    expect(parseCsvValues('open, paid, open, all, ')).toEqual(['open', 'paid']);
    expect(parseCsvValues('open,invalid,paid', ['open', 'paid'])).toEqual(['open', 'paid']);
  });
});

describe('listbox keyboard helpers', () => {
  it('wraps arrows, clamps out-of-range indices, and scopes Home/End to empty queries', () => {
    expect(stepActiveIndex(2, 3, 1)).toBe(0);
    expect(stepActiveIndex(0, 3, -1)).toBe(2);
    expect(stepActiveIndex(0, 0, 1)).toBe(0);
    expect(clampActiveIndex(5, 2)).toBe(1);
    expect(clampActiveIndex(-1, 2)).toBe(0);
    expect(clampActiveIndex(2, 0)).toBe(0);
    expect(nextListboxIndex('ArrowDown', 0, 3, true)).toBe(1);
    expect(nextListboxIndex('ArrowUp', 0, 3, true)).toBe(2);
    expect(nextListboxIndex('Home', 2, 4, false)).toBe(0);
    expect(nextListboxIndex('End', 0, 4, false)).toBe(3);
    expect(nextListboxIndex('Home', 2, 4, true)).toBeNull();
    expect(nextListboxIndex('End', 0, 4, true)).toBeNull();
    expect(nextListboxIndex('ArrowDown', 0, 0, false)).toBeNull();

    const scrollIntoView = vi.fn();
    const fakeList = { querySelector: vi.fn(() => ({ scrollIntoView })) };

    scrollListboxOption(fakeList, 'list-1-2');
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    scrollListboxOption(fakeList, undefined);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });
});

describe('Origin UI option row and selected chips', () => {
  beforeAll(async () => {
    await changeAppLocale('en');
  });

  it('renders right-side check icon only when selected without a left checkbox square', () => {
    const noop = () => {};
    const selectedHtml = renderToStaticMarkup(
      createElement(MultiSelectOptionRow, {
        id: 'opt-1', option: { value: 'a', label: 'Batteries', description: 'BAT-01' },
        isSelected: true, isActive: false, onHover: noop, onSelect: noop,
      })
    );
    const idleHtml = renderToStaticMarkup(
      createElement(MultiSelectOptionRow, {
        id: 'opt-2', option: { value: 'b', label: 'Panels', description: 'PNL-01' },
        isSelected: false, isActive: true, onHover: noop, onSelect: noop,
      })
    );
    const chipsHtml = renderToStaticMarkup(
      createElement(MultiSelectSelectedChips, { selected: OPTIONS, onRemove: noop })
    );

    expect(selectedHtml).toContain('aria-selected="true"');
    expect(selectedHtml).toContain('<svg');
    expect(selectedHtml).toContain('ms-auto');
    expect(selectedHtml).not.toContain('border-ui-border-strong');
    expect(selectedHtml.indexOf('Batteries')).toBeLessThan(selectedHtml.indexOf('<svg'));
    expect(idleHtml).toContain('aria-selected="false"');
    expect(idleHtml).toContain('data-focus=""');
    expect(idleHtml).not.toContain('<svg');
    expect(chipsHtml).toContain('Remove Batteries');
    expect(chipsHtml).toContain('Remove Panels');
  });
});
