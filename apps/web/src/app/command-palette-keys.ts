import type { PaletteEntry } from './palette-entries';

const PAGE_STEP = 8;

export function nextPaletteIndex(key: string, current: number, total: number): number | null {
  if (total === 0) {
    return null;
  }

  const index = Math.max(current, 0);

  switch (key) {
    case 'ArrowDown':
      return (index + 1) % total;
    case 'ArrowUp':
      return (index - 1 + total) % total;
    case 'Home':
      return 0;
    case 'End':
      return total - 1;
    case 'PageDown':
      return Math.min(total - 1, index + PAGE_STEP);
    case 'PageUp':
      return Math.max(0, index - PAGE_STEP);
    default:
      return null;
  }
}

export function filterPaletteEntries(all: PaletteEntry[], searchHits: PaletteEntry[], query: string): PaletteEntry[] {
  const term = query.trim().toLowerCase();

  if (!term) {
    return all;
  }

  const matched = all.filter((entry) => entry.label.toLowerCase().includes(term) || entry.badge.toLowerCase().includes(term));

  return [...matched, ...searchHits];
}
