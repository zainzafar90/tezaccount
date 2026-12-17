import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { hasAnySessionPermission, type SessionResponse } from '../features/auth/auth.api';
import { useSessionQuery } from '../features/auth/auth.queries';
import { useMastersSearch, type SearchPartyHit, type SearchProductHit } from '../features/masters/masters-search.api';
import { filterSyncedParties, filterSyncedProducts } from '../features/masters/masters-sync-filter';
import { useSyncedMasters } from '../features/masters/use-synced-masters';
import type { SmartModulesDto } from '../features/settings/smart-settings.api';
import type { NavigateFn } from './nav-items';
import { CommandPaletteOptions } from './command-palette-options';
import { nextPaletteIndex, filterPaletteEntries } from './command-palette-keys';
import { buildPaletteEntries, buildSearchEntries, type PaletteEntry, type PaletteSearchHits } from './palette-entries';
import { useDebouncedValue } from './use-debounced-value';

const MIN_QUERY_LENGTH = 2;
const HITS_PER_TYPE = 5;
const CUSTOMER_SEARCH_KEYS = ['customers', 'sales_invoices', 'pos_counter', 'sales_orders', 'sales_quotations', 'tranche_receipts'] as const;
const SUPPLIER_SEARCH_KEYS = ['suppliers', 'purchase_orders', 'supplier_bills', 'supplier_credits', 'supplier_payments'] as const;
const PRODUCT_SEARCH_KEYS = ['products', 'pos_counter', 'sales_invoices', 'purchase_orders', 'supplier_bills', 'warehouses'] as const;

function resolvePaletteHits<T>(
  allowed: boolean,
  useLocal: boolean,
  activeLocal: boolean,
  activeRemote: boolean,
  buildLocal: () => { type: 'customers' | 'suppliers' | 'products'; query: string; limit: number; offset: number; items: T[]; total: number },
  remote: { type: 'customers' | 'suppliers' | 'products'; query: string; limit: number; offset: number; items: T[]; total: number } | undefined
) {
  if (!allowed) {
    return undefined;
  }

  if (useLocal && activeLocal) {
    return buildLocal();
  }

  return activeRemote ? remote : undefined;
}

function usePaletteSearch(query: string, enabled: boolean, session?: SessionResponse | null): PaletteSearchHits {
  const trimmed = query.trim();
  const debounced = useDebouncedValue(trimmed, 250);
  const allowCustomers = !session || hasAnySessionPermission(session, CUSTOMER_SEARCH_KEYS, 'view');
  const allowSuppliers = !session || hasAnySessionPermission(session, SUPPLIER_SEARCH_KEYS, 'view');
  const allowProducts = !session || hasAnySessionPermission(session, PRODUCT_SEARCH_KEYS, 'view');
  const custSync = useSyncedMasters<SearchPartyHit>('customers', enabled && allowCustomers);
  const supSync = useSyncedMasters<SearchPartyHit>('suppliers', enabled && allowSuppliers);
  const prodSync = useSyncedMasters<SearchProductHit>('products', enabled && allowProducts);
  const localCust = custSync.ready && !custSync.capped;
  const localSup = supSync.ready && !supSync.capped;
  const localProd = prodSync.ready && !prodSync.capped;
  const activeRemote = enabled && debounced.length >= MIN_QUERY_LENGTH;
  const activeLocal = enabled && trimmed.length >= MIN_QUERY_LENGTH;
  const customers = useMastersSearch<SearchPartyHit>('customers', debounced, activeRemote && allowCustomers && !localCust, HITS_PER_TYPE);
  const suppliers = useMastersSearch<SearchPartyHit>('suppliers', debounced, activeRemote && allowSuppliers && !localSup, HITS_PER_TYPE);
  const products = useMastersSearch<SearchProductHit>('products', debounced, activeRemote && allowProducts && !localProd, HITS_PER_TYPE);

  return useMemo(() => {
    if (!activeLocal && !activeRemote) {
      return {};
    }

    return {
      customers: resolvePaletteHits(
        allowCustomers, localCust, activeLocal, activeRemote,
        () => ({ type: 'customers', query: trimmed, limit: HITS_PER_TYPE, offset: 0, ...filterSyncedParties(custSync.items, trimmed, HITS_PER_TYPE) }),
        customers.data
      ),
      suppliers: resolvePaletteHits(
        allowSuppliers, localSup, activeLocal, activeRemote,
        () => ({ type: 'suppliers', query: trimmed, limit: HITS_PER_TYPE, offset: 0, ...filterSyncedParties(supSync.items, trimmed, HITS_PER_TYPE) }),
        suppliers.data
      ),
      products: resolvePaletteHits(
        allowProducts, localProd, activeLocal, activeRemote,
        () => ({ type: 'products', query: trimmed, limit: HITS_PER_TYPE, offset: 0, ...filterSyncedProducts(prodSync.items, trimmed, undefined, HITS_PER_TYPE) }),
        products.data
      ),
    };
  }, [
    activeLocal, activeRemote, allowCustomers, allowSuppliers, allowProducts, localCust, localSup, localProd,
    trimmed, custSync.items, supSync.items, prodSync.items, customers.data, suppliers.data, products.data,
  ]);
}

export interface CommandPaletteProps {
  isOpen: boolean;
  modules: SmartModulesDto;
  onClose: () => void;
  onNavigate: NavigateFn;
}

export function CommandPalette({ isOpen, modules, onClose, onNavigate }: CommandPaletteProps) {
  const { t } = useTranslation('nav');
  const { data: session } = useSessionQuery();
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const allEntries = useMemo(() => buildPaletteEntries(modules, t, session), [modules, t, session]);
  const hits = usePaletteSearch(query, isOpen, session);
  const searchEntries = useMemo(() => buildSearchEntries(hits, t), [hits, t]);
  const filtered = useMemo(() => filterPaletteEntries(allEntries, searchEntries, query), [allEntries, searchEntries, query]);
  const safeIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : -1;
  const activeEntry = safeIndex >= 0 ? filtered[safeIndex] : undefined;
  const activeOptionId = activeEntry ? `${listId}-${activeEntry.key}` : undefined;

  useEffect(() => {
    if (!activeOptionId) {
      return;
    }

    listRef.current?.querySelector(`[id="${CSS.escape(activeOptionId)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [activeOptionId]);

  function close() {
    setQuery('');
    setActiveIndex(0);
    onClose();
  }

  function executeEntry(entry: PaletteEntry) {
    close();
    onNavigate(entry.section, entry.params);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) {
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();

      if (activeEntry) {
        executeEntry(activeEntry);
      }

      return;
    }

    const next = nextPaletteIndex(event.key, safeIndex, filtered.length);

    if (next !== null) {
      event.preventDefault();
      setActiveIndex(next);
    }
  }

  return (
    <Dialog open={isOpen} onClose={close} className="relative z-[60]">
      <DialogBackdrop className="fixed inset-0 bg-ui-bg-overlay" />
      <div className="fixed inset-0 flex items-start justify-center px-3 pt-[12vh] sm:pt-[14vh]">
        <DialogPanel className="flex max-h-[min(36rem,76dvh)] w-full max-w-xl flex-col overflow-hidden rounded-lg bg-ui-bg-base shadow-elevation-modal">
          <DialogTitle className="sr-only">{t('palette.ariaLabel')}</DialogTitle>
          <div className="flex shrink-0 items-center gap-x-2 border-b border-ui-border-base px-4">
            <Search aria-hidden="true" className="size-4 shrink-0 text-ui-fg-muted" />
            <input
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={activeOptionId}
              aria-autocomplete="list"
              aria-label={t('palette.ariaLabel')}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder={t('palette.placeholder')}
              className="h-12 min-w-0 flex-1 bg-transparent text-base text-ui-fg-base outline-none placeholder:text-ui-fg-muted sm:text-sm"
            />
            <kbd className="hidden rounded-md bg-ui-tag-neutral-bg px-1.5 py-0.5 font-sans text-xs text-ui-fg-muted sm:inline">Esc</kbd>
          </div>
          <CommandPaletteOptions
            listId={listId}
            listRef={listRef}
            entries={filtered}
            activeIndex={safeIndex}
            emptyLabel={t('palette.empty')}
            onHover={setActiveIndex}
            onSelect={executeEntry}
          />
        </DialogPanel>
      </div>
    </Dialog>
  );
}
