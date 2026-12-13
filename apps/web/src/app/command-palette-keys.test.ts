import { describe, expect, it } from 'vitest';
import { filterPaletteEntries, nextPaletteIndex } from './command-palette-keys';
import type { PaletteEntry } from './palette-entries';

function entry(key: string, label: string, badge = 'Go to'): PaletteEntry {
  return { key, label, badge, section: 'dashboard' };
}

describe('command palette keyboard', () => {
  it('wraps arrow navigation and clamps paging keys', () => {
    expect(nextPaletteIndex('ArrowDown', 39, 40)).toBe(0);
    expect(nextPaletteIndex('ArrowUp', 0, 40)).toBe(39);
    expect(nextPaletteIndex('PageDown', 35, 40)).toBe(39);
    expect(nextPaletteIndex('PageUp', 3, 40)).toBe(0);
    expect(nextPaletteIndex('Home', 20, 40)).toBe(0);
    expect(nextPaletteIndex('End', 2, 40)).toBe(39);
  });

  it('ignores other keys and empty lists', () => {
    expect(nextPaletteIndex('a', 2, 40)).toBeNull();
    expect(nextPaletteIndex('ArrowDown', -1, 0)).toBeNull();
    expect(nextPaletteIndex('ArrowDown', -1, 3)).toBe(1);
  });

  it('matches labels or badges and appends live search hits', () => {
    const all = [entry('a', 'Sales — Invoices'), entry('b', 'Purchases — Bills'), entry('c', 'New Invoice', 'Create')];
    const hits = [entry('h', 'Al-Madina Repair Lab', 'Customer')];

    expect(filterPaletteEntries(all, hits, '').map((e) => e.key)).toEqual(['a', 'b', 'c']);
    expect(filterPaletteEntries(all, hits, 'invoice').map((e) => e.key)).toEqual(['a', 'c', 'h']);
    expect(filterPaletteEntries(all, hits, 'create').map((e) => e.key)).toEqual(['c', 'h']);
  });
});
