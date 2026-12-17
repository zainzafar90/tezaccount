import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Popover, PopoverPanel } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import { useDebouncedValue } from '../../app/use-debounced-value';
import { useMastersSearch, type SearchPartyHit } from '../../features/masters/masters-search.api';
import { filterSyncedParties } from '../../features/masters/masters-sync-filter';
import { useSyncedMasters } from '../../features/masters/use-synced-masters';
import { cn } from './cn';
import { clampActiveIndex, nextListboxIndex } from './listbox-keys';
import { summarizeSelection } from './multi-select';
import {
  MULTI_SELECT_PANEL_CLASSES, MultiSelectFooter, MultiSelectOptionRow,
  MultiSelectSearchInput, MultiSelectSelectedChips, MultiSelectTrigger,
} from './multi-select-chrome';
import type { SelectOption } from './select';

export interface AsyncMultiSelectProps {
  ariaLabel: string;
  entityType: 'customers' | 'suppliers';
  value: SelectOption[];
  allLabel: string;
  searchPlaceholder: string;
  countLabel: (count: number) => string;
  clearLabel: string;
  compact?: boolean;
  className?: string;
  mapOption: (item: SearchPartyHit) => SelectOption;
  onChange: (value: SelectOption[]) => void;
}

export function toggleOption(value: SelectOption[], option: SelectOption): SelectOption[] {
  return value.some((v) => v.value === option.value) ? value.filter((v) => v.value !== option.value) : [...value, option];
}

export function AsyncMultiSelect(props: AsyncMultiSelectProps) {
  const { ariaLabel, value, allLabel, countLabel, compact = false, className, onChange } = props;
  const summary = summarizeSelection(value.map((v) => v.value), value, allLabel, countLabel);

  return (
    <Popover className={cn('relative', className)}>
      {({ open }) => (
        <>
          <MultiSelectTrigger
            ariaLabel={ariaLabel}
            summary={summary}
            selectedCount={value.length}
            open={open}
            compact={compact}
            onClear={() => onChange([])}
          />
          <PopoverPanel
            anchor={{ to: 'bottom start', gap: 6, padding: 12 }}
            className={MULTI_SELECT_PANEL_CLASSES}
          >
            <AsyncMultiSelectPanelBody {...props} isOpen={open} />
          </PopoverPanel>
        </>
      )}
    </Popover>
  );
}

function AsyncMultiSelectPanelBody({
  ariaLabel, entityType, value, searchPlaceholder, clearLabel, isOpen, mapOption, onChange,
}: AsyncMultiSelectProps & { isOpen: boolean }) {
  const { t } = useTranslation(['ui', 'common']);
  const listId = useId();
  const [searchText, setSearchText] = useState('');
  const [rawActiveIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const synced = useSyncedMasters<SearchPartyHit>(entityType, true);
  const useLocal = synced.ready && !synced.capped;
  const debounced = useDebouncedValue(searchText, 160);
  const query = useMastersSearch<SearchPartyHit>(entityType, debounced, !useLocal, 40);
  const picked = new Set(value.map((v) => v.value));
  const rawItems = useMemo(
    () => (useLocal ? filterSyncedParties(synced.items, searchText, 60).items : (query.data?.items ?? [])),
    [useLocal, synced.items, searchText, query.data]
  );
  const activeQuery = useLocal ? searchText.trim() : debounced.trim();
  const mapped = rawItems.map(mapOption);
  const rows = activeQuery ? mapped : [...value, ...mapped.filter((opt) => !picked.has(opt.value))];
  const loading = !useLocal && (searchText.trim() !== debounced.trim() || query.isLoading);
  const activeIndex = clampActiveIndex(rawActiveIndex, rows.length);
  const activeId = rows[activeIndex] ? `${listId}-${activeIndex}` : undefined;

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const next = nextListboxIndex(event.key, activeIndex, rows.length, searchText.length > 0);

    if (next !== null) {
      event.preventDefault();
      setActiveIndex(next);

      return;
    }

    const active = rows[activeIndex];

    if (event.key === 'Enter' && active) {
      event.preventDefault();
      onChange(toggleOption(value, active));
    }
  }

  return (
    <>
      <MultiSelectSearchInput
        inputRef={inputRef}
        listId={listId}
        activeId={activeId}
        value={searchText}
        placeholder={searchPlaceholder}
        onKeyDown={handleKeyDown}
        onChange={(next) => {
          setSearchText(next);
          setActiveIndex(0);
        }}
      />
      <MultiSelectSelectedChips
        selected={value}
        onRemove={(opt) => onChange(toggleOption(value, opt))}
      />
      <ul
        id={listId}
        role="listbox"
        data-open={isOpen ? '' : undefined}
        aria-multiselectable="true"
        aria-label={ariaLabel}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1"
      >
        {loading && rows.length === 0 && (
          <li className="px-3 py-2 text-xs text-ui-fg-muted">{t('common:states.searching')}</li>
        )}
        {!loading && rows.length === 0 && (
          <li className="px-3 py-2 text-xs text-ui-fg-muted">{t('combobox.noMatches', { query: searchText.trim() })}</li>
        )}
        {rows.map((opt, idx) => (
          <MultiSelectOptionRow
            key={opt.value}
            id={`${listId}-${idx}`}
            option={opt}
            isSelected={picked.has(opt.value)}
            isActive={idx === activeIndex}
            onHover={() => setActiveIndex(idx)}
            onSelect={() => onChange(toggleOption(value, opt))}
          />
        ))}
      </ul>
      <MultiSelectFooter
        count={value.length}
        clearLabel={clearLabel}
        onClear={() => {
          onChange([]);
          inputRef.current?.focus();
        }}
      />
    </>
  );
}
