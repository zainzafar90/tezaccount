import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

export type SortDir = 'asc' | 'desc';

export function nextSortState(
  currentBy: string,
  currentDir: SortDir,
  clickedKey: string,
  defaultDir: SortDir = 'asc',
  resetTo?: { sortBy: string; sortDir: SortDir }
): { sortBy: string; sortDir: SortDir } {
  if (currentBy !== clickedKey) {
    return { sortBy: clickedKey, sortDir: defaultDir };
  }

  const oppositeDir: SortDir = defaultDir === 'asc' ? 'desc' : 'asc';

  if (currentDir === defaultDir) {
    return { sortBy: clickedKey, sortDir: oppositeDir };
  }

  if (resetTo && clickedKey !== resetTo.sortBy) {
    return resetTo;
  }

  return { sortBy: clickedKey, sortDir: defaultDir };
}

export interface SortableHeaderProps {
  label: string;
  sortKey: string;
  activeSortBy?: string;
  activeSortDir?: SortDir;
  align?: 'start' | 'end';
  className?: string;
  onSort: (key: string) => void;
}

export function SortableHeader({
  label,
  sortKey,
  activeSortBy,
  activeSortDir = 'asc',
  align = 'start',
  className = 'px-4 py-3',
  onSort,
}: SortableHeaderProps) {
  const isActive = activeSortBy === sortKey;
  let ariaSort: 'ascending' | 'descending' | 'none' = 'none';

  if (isActive) {
    ariaSort = activeSortDir === 'desc' ? 'descending' : 'ascending';
  }

  let Icon = ArrowUpDown;

  if (isActive) {
    Icon = activeSortDir === 'desc' ? ArrowDown : ArrowUp;
  }

  return (
    <th
      aria-sort={ariaSort}
      className={`${className} whitespace-nowrap ${align === 'end' ? 'text-end' : 'text-start'}`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`-mx-1 inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-sm px-1 outline-none transition-colors hover:text-ui-fg-base focus-visible:shadow-borders-focus ${
          align === 'end' ? 'flex-row-reverse' : ''
        } ${isActive ? 'text-ui-fg-base' : ''}`}
      >
        <span>{label}</span>
        <Icon aria-hidden="true" className={`size-3.5 shrink-0 ${isActive ? 'text-ui-fg-interactive' : 'text-ui-fg-muted opacity-60'}`} />
      </button>
    </th>
  );
}
