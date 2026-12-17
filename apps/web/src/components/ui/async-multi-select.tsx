import { useMemo, useState } from 'react';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useDebouncedValue } from '../../app/use-debounced-value';
import { useMastersSearch, type SearchPartyHit } from '../../features/masters/masters-search.api';
import { filterSyncedParties } from '../../features/masters/masters-sync-filter';
import { useSyncedMasters } from '../../features/masters/use-synced-masters';
import { cn } from './cn';
import { FIELD_CLASSES } from './field-styles';
import { summarizeSelection } from './multi-select';
import type { SelectOption } from './select';

export interface AsyncMultiSelectProps {
  ariaLabel: string;
  entityType: 'customers' | 'suppliers';
  value: SelectOption[];
  allLabel: string;
  searchPlaceholder: string;
  countLabel: (count: number) => string;
  clearLabel: string;
  className?: string;
  mapOption: (item: SearchPartyHit) => SelectOption;
  onChange: (value: SelectOption[]) => void;
}

export function toggleOption(value: SelectOption[], option: SelectOption): SelectOption[] {
  return value.some((v) => v.value === option.value) ? value.filter((v) => v.value !== option.value) : [...value, option];
}

export function AsyncMultiSelect({
  ariaLabel, entityType, value, allLabel, searchPlaceholder, countLabel, clearLabel, className, mapOption, onChange,
}: AsyncMultiSelectProps) {
  const [searchText, setSearchText] = useState('');
  const synced = useSyncedMasters<SearchPartyHit>(entityType, true);
  const useLocal = synced.ready && !synced.capped;
  const debounced = useDebouncedValue(searchText, 160);
  const query = useMastersSearch<SearchPartyHit>(entityType, debounced, !useLocal, 40);
  const picked = new Set(value.map((v) => v.value));
  const rawItems = useMemo(
    () => (useLocal ? filterSyncedParties(synced.items, searchText, 60).items : (query.data?.items ?? [])),
    [useLocal, synced.items, searchText, query.data]
  );
  const found = rawItems.map(mapOption).filter((opt) => !picked.has(opt.value));
  const activeQuery = useLocal ? searchText.trim() : debounced;
  const rows = activeQuery ? found : [...value, ...found];
  const summary = summarizeSelection(value.map((v) => v.value), value, allLabel, countLabel);

  return (
    <Popover className={cn('relative', className)}>
      <PopoverButton
        aria-label={ariaLabel}
        className={cn('group relative flex w-full cursor-pointer items-center gap-2 py-2.5 ps-3.5 pe-9 text-start text-base/6 sm:py-1.5 sm:ps-3 sm:text-sm/5', FIELD_CLASSES)}
      >
        <span className={cn('truncate', value.length === 0 ? 'text-ui-fg-muted' : 'font-medium')}>{summary}</span>
        <ChevronDown className="pointer-events-none absolute end-2.5 size-4 text-ui-fg-muted transition-transform group-data-open:rotate-180" />
      </PopoverButton>

      <PopoverPanel
        anchor={{ to: 'bottom start', gap: 6, padding: 12 }}
        className="z-[80] w-[var(--button-width)] min-w-96 max-w-[calc(100vw-2rem)] rounded-lg bg-ui-bg-base p-1 shadow-elevation-flyout"
      >
        <div className="relative mb-1">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ui-fg-muted" />
          <input
            autoFocus
            value={searchText}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            onChange={(e) => setSearchText(e.target.value)}
            className="w-full rounded-lg bg-ui-tag-neutral-bg py-1.5 ps-8 pe-2.5 text-sm text-ui-fg-base outline-none placeholder:text-ui-fg-muted"
          />
        </div>
        {value.length > 0 && (
          <button type="button" onClick={() => onChange([])} className="w-full cursor-pointer rounded-lg px-2.5 py-1.5 text-start text-sm font-medium text-ui-fg-interactive hover:bg-ui-bg-base-hover">
            {clearLabel}
          </button>
        )}
        <ul className="max-h-72 overflow-y-auto">
          {rows.map((opt) => {
            const isOn = picked.has(opt.value);

            return (
              <li key={opt.value}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={isOn}
                  onClick={() => onChange(toggleOption(value, opt))}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-sm text-ui-fg-base hover:bg-ui-bg-base-hover"
                >
                  <span className={cn('flex size-4 shrink-0 items-center justify-center rounded border', isOn ? 'border-ui-bg-interactive bg-ui-bg-interactive' : 'border-ui-border-strong bg-ui-bg-field')}>
                    {isOn && <Check className="size-3 text-ui-fg-on-color" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">{opt.label}</span>
                  {opt.description && <span className="shrink-0 font-mono-num text-xs text-ui-fg-muted">{opt.description}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </PopoverPanel>
    </Popover>
  );
}
