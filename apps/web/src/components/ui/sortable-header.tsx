import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { cn } from './cn';

export type SortDir = 'asc' | 'desc';

export function nextSortState(
  currentBy: string,
  currentDir: SortDir,
  clickedKey: string,
  defaultDir: SortDir = 'asc'
): { sortBy: string; sortDir: SortDir } {
  if (currentBy !== clickedKey) {
    return { sortBy: clickedKey, sortDir: defaultDir };
  }

  return { sortBy: clickedKey, sortDir: currentDir === 'asc' ? 'desc' : 'asc' };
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
  className = 'px-3.5 py-2.5',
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
      className={cn(
        'whitespace-nowrap text-xs/4 font-medium text-[var(--ui-fg-muted)]',
        className,
        align === 'end' ? 'text-end' : 'text-start'
      )}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          'inline-flex cursor-pointer items-center gap-1 whitespace-nowrap font-medium transition-colors hover:text-[var(--ui-fg-base)]',
          align === 'end' && 'flex-row-reverse',
          isActive && 'text-[var(--ui-fg-base)]'
        )}
      >
        <span className="whitespace-nowrap">{label}</span>
        <Icon className={cn('size-3 shrink-0', isActive ? 'text-emerald-600 dark:text-emerald-400' : 'opacity-45')} />
      </button>
    </th>
  );
}
