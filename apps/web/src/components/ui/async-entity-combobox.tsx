import { useMemo, useState, type Ref } from 'react';
import { useDebouncedValue } from '../../app/use-debounced-value';
import {
  useMastersSearch,
  type SearchPartyHit,
  type SearchProductHit,
} from '../../features/masters/masters-search.api';
import { filterSyncedParties } from '../../features/masters/masters-sync-filter';
import { useSyncedMasters } from '../../features/masters/use-synced-masters';
import { Combobox, type ComboboxOption } from './combobox';

export interface AsyncEntityComboboxProps<T extends { id: string }> {
  id?: string;
  label?: string;
  ariaLabel?: string;
  entityType: 'products' | 'customers' | 'suppliers';
  value: string;
  fallbackOption?: ComboboxOption;
  placeholder?: string;
  compact?: boolean;
  clearable?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  inStock?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  className?: string;
  createLabel?: string;
  onCreate?: (query: string) => void;
  onCommitSelect?: (value: string, item?: T) => void;
  mapOption: (item: T) => ComboboxOption;
  onSelect: (value: string, item?: T) => void;
}

export function buildAsyncOptions<T extends { id: string }>(
  items: T[],
  value: string,
  pinned: T | null,
  fallbackOption: ComboboxOption | undefined,
  mapOption: (item: T) => ComboboxOption,
): ComboboxOption[] {
  const opts = items.map(mapOption);

  if (!value || opts.some((o) => o.value === value)) {
    return opts;
  }

  const pinnedOption = pinned ? mapOption(pinned) : null;
  const keep = pinnedOption?.value === value ? pinnedOption : null;
  const fallback = fallbackOption?.value === value ? fallbackOption : null;
  const selected = keep ?? fallback;

  return selected ? [selected, ...opts] : opts;
}

export function AsyncEntityCombobox<T extends SearchProductHit | SearchPartyHit>({
  id,
  label,
  ariaLabel,
  entityType,
  value,
  fallbackOption,
  placeholder,
  compact = false,
  clearable = true,
  disabled = false,
  autoFocus = false,
  inStock,
  inputRef,
  className,
  createLabel,
  onCreate,
  onCommitSelect,
  mapOption,
  onSelect,
}: AsyncEntityComboboxProps<T>) {
  const [searchText, setSearchText] = useState('');
  const syncEnabled = entityType === 'customers' || entityType === 'suppliers';
  const synced = useSyncedMasters<SearchPartyHit>(syncEnabled ? entityType : 'customers', syncEnabled);
  const useLocal = syncEnabled && synced.ready && !synced.capped;
  const debounced = useDebouncedValue(searchText, 160);
  const query = useMastersSearch<T>(entityType, debounced, !useLocal, 40, inStock ? { inStock: true } : undefined);
  const [pinned, setPinned] = useState<T | null>(null);
  const term = searchText.trim();
  const pending = useLocal ? false : term !== debounced.trim() || query.isPlaceholderData || query.isLoading;
  const pinValue = term ? '' : value;

  const { options, itemById, totalCount } = useMemo(() => {
    const localResult = useLocal ? filterSyncedParties(synced.items, searchText, 60) : null;
    const items = (localResult ? localResult.items : (query.data?.items ?? [])) as T[];
    const byId = new Map<string, T>(items.map((it) => [it.id, it]));
    const localSelected = useLocal && pinValue ? (synced.items.find((it) => it.id === pinValue) as T | undefined) ?? null : null;

    return {
      options: buildAsyncOptions(items, pinValue, pinned ?? localSelected, fallbackOption, mapOption),
      itemById: byId,
      totalCount: localResult ? localResult.total : query.data?.total,
    };
  }, [useLocal, synced.items, searchText, query.data, mapOption, pinValue, pinned, fallbackOption]);

  return (
    <Combobox
      id={id}
      label={label}
      ariaLabel={ariaLabel}
      value={value}
      options={options}
      totalCount={pending ? undefined : totalCount}
      loading={pending}
      serverFiltered
      placeholder={placeholder}
      compact={compact}
      clearable={clearable}
      disabled={disabled}
      autoFocus={autoFocus}
      inputRef={inputRef}
      className={className}
      createLabel={createLabel}
      onCreate={onCreate}
      onSearchChange={setSearchText}
      onCommitSelect={(nextId) => onCommitSelect?.(nextId, itemById.get(nextId))}
      onChange={(nextId) => {
        if (!nextId) {
          setPinned(null);
          onSelect('', undefined);

          return;
        }

        const hit = itemById.get(nextId);

        if (hit) {
          setPinned(hit);
        }

        onSelect(nextId, hit);
      }}
    />
  );
}
