import { useMemo, useState, type Ref } from 'react';
import { useDebouncedValue } from '../../app/use-debounced-value';
import {
  useMastersSearch,
  type SearchPartyHit,
  type SearchProductHit,
} from '../../features/masters/masters-search.api';
import { filterSyncedParties, filterSyncedProducts } from '../../features/masters/masters-sync-filter';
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

export function buildAsyncItemMap<T extends { id: string }>(items: T[], selectedItem: T | null): Map<string, T> {
  const byId = new Map<string, T>(items.map((it) => [it.id, it]));

  if (selectedItem && !byId.has(selectedItem.id)) {
    byId.set(selectedItem.id, selectedItem);
  }

  return byId;
}

function filterSyncedItems<T extends SearchProductHit | SearchPartyHit>(
  entityType: 'products' | 'customers' | 'suppliers',
  items: readonly T[],
  searchText: string,
  inStock: boolean | undefined
): { items: T[]; total: number } {
  if (entityType === 'products') {
    const res = filterSyncedProducts(items as readonly SearchProductHit[], searchText, { inStock }, 60);

    return { items: res.items as T[], total: res.total };
  }

  const res = filterSyncedParties(items as readonly SearchPartyHit[], searchText, 60);

  return { items: res.items as T[], total: res.total };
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
  const synced = useSyncedMasters<T>(entityType, true);
  const useLocal = synced.ready && !synced.capped;
  const debounced = useDebouncedValue(searchText, 160);
  const query = useMastersSearch<T>(entityType, debounced, !useLocal, 40, inStock ? { inStock: true } : undefined);
  const [pinned, setPinned] = useState<T | null>(null);
  const term = searchText.trim();
  const pending = useLocal ? false : term !== debounced.trim() || query.isPlaceholderData || query.isLoading;
  const pinValue = term ? '' : value;

  const { options, itemById, totalCount } = useMemo(() => {
    const localResult = useLocal ? filterSyncedItems(entityType, synced.items, searchText, inStock) : null;
    const items = localResult ? localResult.items : (query.data?.items ?? []);
    const localSelected = useLocal && pinValue ? synced.items.find((it) => it.id === pinValue) ?? null : null;
    const selectedItem = pinned ?? localSelected;
    const byId = buildAsyncItemMap(items, selectedItem);

    return {
      options: buildAsyncOptions(items, pinValue, selectedItem, fallbackOption, mapOption),
      itemById: byId,
      totalCount: localResult ? localResult.total : query.data?.total,
    };
  }, [useLocal, entityType, synced.items, searchText, inStock, query.data, mapOption, pinValue, pinned, fallbackOption]);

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
