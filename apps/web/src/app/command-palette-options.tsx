import type { RefObject } from 'react';
import { Badge } from '../components/ui/badge';
import { cn } from '../components/ui/cn';
import type { PaletteEntry } from './palette-entries';

export interface CommandPaletteOptionsProps {
  listId: string;
  listRef: RefObject<HTMLDivElement | null>;
  entries: PaletteEntry[];
  activeIndex: number;
  emptyLabel: string;
  onHover: (index: number) => void;
  onSelect: (entry: PaletteEntry) => void;
}

export function CommandPaletteOptions({ listId, listRef, entries, activeIndex, emptyLabel, onHover, onSelect }: CommandPaletteOptionsProps) {
  if (entries.length === 0) {
    return <p className="px-4 py-10 text-center text-sm text-ui-fg-muted">{emptyLabel}</p>;
  }

  return (
    <div ref={listRef} id={listId} role="listbox" className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-py-2 p-2">
      {entries.map((entry, index) => {
        const isActive = index === activeIndex;

        return (
          <div
            key={entry.key}
            id={`${listId}-${entry.key}`}
            role="option"
            aria-selected={isActive}
            tabIndex={-1}
            onMouseMove={() => onHover(index)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onSelect(entry)}
            className={cn(
              'flex h-9 cursor-pointer items-center justify-between gap-x-3 rounded-md px-2 text-sm text-ui-fg-base',
              isActive && 'bg-ui-bg-base-hover'
            )}
          >
            <span className="truncate">{entry.label}</span>
            <Badge color={isActive ? 'emerald' : 'zinc'} className="shrink-0">
              {entry.badge}
            </Badge>
          </div>
        );
      })}
    </div>
  );
}
