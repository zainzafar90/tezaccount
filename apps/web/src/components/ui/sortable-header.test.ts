import { describe, expect, it } from 'vitest';
import { nextSortState } from './sortable-header';

describe('nextSortState', () => {
  it('cycles a non-default column through defaultDir, oppositeDir, then resets to default', () => {
    const reset = { sortBy: 'date', sortDir: 'desc' as const };
    const s1 = nextSortState('date', 'desc', 'total', 'desc', reset);

    expect(s1).toEqual({ sortBy: 'total', sortDir: 'desc' });

    const s2 = nextSortState(s1.sortBy, s1.sortDir, 'total', 'desc', reset);

    expect(s2).toEqual({ sortBy: 'total', sortDir: 'asc' });

    const s3 = nextSortState(s2.sortBy, s2.sortDir, 'total', 'desc', reset);

    expect(s3).toEqual({ sortBy: 'date', sortDir: 'desc' });
  });

  it('toggles the default column cleanly without getting stuck', () => {
    const reset = { sortBy: 'date', sortDir: 'desc' as const };
    const s1 = nextSortState('date', 'desc', 'date', 'desc', reset);

    expect(s1).toEqual({ sortBy: 'date', sortDir: 'asc' });

    const s2 = nextSortState(s1.sortBy, s1.sortDir, 'date', 'desc', reset);

    expect(s2).toEqual({ sortBy: 'date', sortDir: 'desc' });
  });

  it('clears directory sort to empty sortBy on the 3rd click', () => {
    const reset = { sortBy: '', sortDir: 'asc' as const };
    const s1 = nextSortState('', 'asc', 'salePrice', 'desc', reset);
    const s2 = nextSortState(s1.sortBy, s1.sortDir, 'salePrice', 'desc', reset);
    const s3 = nextSortState(s2.sortBy, s2.sortDir, 'salePrice', 'desc', reset);

    expect([s1, s2, s3]).toEqual([
      { sortBy: 'salePrice', sortDir: 'desc' },
      { sortBy: 'salePrice', sortDir: 'asc' },
      { sortBy: '', sortDir: 'asc' },
    ]);
  });
});
