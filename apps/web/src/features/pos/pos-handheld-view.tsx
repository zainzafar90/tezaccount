import { useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDebouncedValue } from '../../app/use-debounced-value';
import { fetchMastersSearch, useMastersSearch, type SearchProductHit } from '../masters/masters-search.api';
import { PosHandheldResults } from './pos-handheld-results';
import { parsePosSearchQuery, type PosCatalogKeyboardHandle } from './pos-keyboard-utils';
import { cachedPosProductLists, searchCachedProducts } from './pos-offline-catalog';
import { pickHandheldHit } from './pos-product-search';
import type { PendingSearchHandle } from './use-pos-pending-search';

export interface PosHandheldViewProps {
  cartQtyById: ReadonlyMap<string, number>; currencyPrefix: string;
  searchInputRef: RefObject<HTMLInputElement | null>; catalogNavRef: RefObject<PosCatalogKeyboardHandle | null>;
  saleEpoch: number; isOffline: boolean; pendingSearch?: PendingSearchHandle; cart: ReactNode;
  onReserveSeq?: () => number;
  onAdd: (prod: SearchProductHit, qty?: number, saleEpoch?: number, scanSeq?: number) => void;
}

const HANDHELD_RESULT_LIMIT = 20;
const POS_SELLABLE = { posSellable: true };

export function PosHandheldView(props: PosHandheldViewProps) {
  const { cartQtyById, currencyPrefix, searchInputRef, catalogNavRef, saleEpoch, isOffline, pendingSearch, cart, onReserveSeq, onAdd } = props;
  const { t } = useTranslation('pos');
  const qc = useQueryClient();
  const [typed, setTyped] = useState({ epoch: saleEpoch, text: '' });
  const inputGenRef = useRef(0);
  const activeSubmittedGenRef = useRef(-1);
  const activeSubmittedTokenRef = useRef<number | null>(null);
  const searchEpochRef = useRef(saleEpoch);
  const searchRef = useRef('');

  if (searchEpochRef.current !== saleEpoch) {
    searchEpochRef.current = saleEpoch;
    searchRef.current = '';
    inputGenRef.current += 1;
  }

  const search = typed.epoch === saleEpoch ? typed.text : '';
  const parsed = parsePosSearchQuery(search);
  const debouncedTerm = useDebouncedValue(parsed.term, 150);
  const isSearching = parsed.term.length > 0;

  useMastersSearch<SearchProductHit>('products', '', !isOffline, 40, POS_SELLABLE, 0);
  const resultsQuery = useMastersSearch<SearchProductHit>('products', debouncedTerm, isSearching && !isOffline, HANDHELD_RESULT_LIMIT, POS_SELLABLE, 0
  );
  const isCurrent = isSearching && debouncedTerm === parsed.term && !resultsQuery.isPlaceholderData
    && (resultsQuery.data?.query.trim().toLowerCase() ?? '') === parsed.term.trim().toLowerCase();
  const offlineItems = isSearching ? cachedMatches(parsed.term) : [];
  const items = isOffline ? offlineItems : liveMatches();

  function liveMatches(): SearchProductHit[] {
    return isCurrent ? (resultsQuery.data?.items ?? []) : [];
  }

  /* Offline: search pages already loaded this session for active branch */
  function cachedMatches(term: string): SearchProductHit[] {
    return searchCachedProducts(cachedPosProductLists(qc), term, HANDHELD_RESULT_LIMIT);
  }

  function setSearch(text: string) {
    inputGenRef.current += 1;
    searchEpochRef.current = saleEpoch;
    searchRef.current = text;
    setTyped({ epoch: saleEpoch, text });
  }

  function cancelActiveSubmission() {
    if (inputGenRef.current === activeSubmittedGenRef.current && activeSubmittedTokenRef.current !== null) {
      pendingSearch?.cancelToken(activeSubmittedTokenRef.current);
      activeSubmittedTokenRef.current = null;
    }
  }

  function pick(prod: SearchProductHit, qty = parsed.qty, epoch = saleEpoch, clearInput = true, scanSeq?: number) {
    onAdd(prod, qty, epoch, scanSeq);

    if (clearInput) {
      setSearch('');
    }
  }

  async function submitSearch() {
    const term = parsed.term;

    if (!term) {
      return;
    }

    const epoch = saleEpoch;
    const qty = parsed.qty;
    const scanSeq = onReserveSeq?.();
    const submittedRaw = searchRef.current;
    const ready = isOffline || isCurrent;
    const needsAsync = !ready;

    if (needsAsync) {
      setSearch('');
    }

    const submitGen = ++inputGenRef.current;

    activeSubmittedGenRef.current = submitGen;
    const pending = pendingSearch?.begin();

    activeSubmittedTokenRef.current = pending?.token ?? null;

    try {
      const fresh = needsAsync
        ? await fetchMastersSearch<SearchProductHit>('products', term, 16, 0, POS_SELLABLE).catch(() => null)
        : null;

      if (pending && !pendingSearch?.isCurrent(pending.cancelEpoch, pending.token)) {
        return;
      }

      const usedOfflineFallback = isOffline || (needsAsync && !fresh);
      let sourceItems = items;

      if (fresh) {
        sourceItems = fresh.items;
      } else if (usedOfflineFallback) {
        sourceItems = isOffline ? items : cachedMatches(term);
      }

      const hit = pickHandheldHit(sourceItems, term, usedOfflineFallback);
      const isUnchanged = inputGenRef.current === submitGen && (needsAsync ? searchRef.current === '' : searchRef.current === submittedRaw);

      if (hit) {
        pick(hit, qty, epoch, !needsAsync && isUnchanged, scanSeq);
      } else if (isUnchanged) {
        if (needsAsync) {
          setSearch(submittedRaw);
        }

        searchInputRef.current?.blur();
      }
    } finally {
      if (pending) {
        pendingSearch?.end(pending.token);
      }
    }
  }

  catalogNavRef.current = {
    move: () => undefined,
    addHighlighted: () => void submitSearch(),
    typeChar: (ch: string) => setSearch(search + ch),
    hasSearchText: () => search.length > 0,
  };

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();

      if (!search) {
        pendingSearch?.cancelAll();
      } else {
        cancelActiveSubmission();
      }

      setSearch('');

      return;
    }

    if (event.key === 'Enter' && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      void submitSearch();
    }
  }

  return (
    <div data-pos-handheld="true" className="flex flex-col gap-3">
      <div className="sticky top-[57px] z-20 -mx-4 bg-white/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 dark:bg-zinc-900/95">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
          <input
            ref={searchInputRef} type="search" enterKeyHint="search" data-pos-search="true"
            aria-label={t('page.searchPlaceholder')} placeholder={t('page.handheldSearchPlaceholder')}
            value={search} onKeyDown={handleKeyDown} onChange={(e) => setSearch(e.target.value)}
            className="h-11 w-full rounded-xl border border-zinc-950/15 bg-white ps-9 pe-10 text-base text-zinc-950 outline-none placeholder:text-zinc-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/25 dark:border-white/15 dark:bg-zinc-900 dark:text-white [&::-webkit-search-cancel-button]:hidden"
          />
          {search && (
            <button
              type="button" aria-label={t('page.clearSearch')}
              onClick={() => {
                cancelActiveSubmission();
                setSearch('');
                searchInputRef.current?.focus();
              }}
              className="absolute end-1 top-1/2 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-zinc-500"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      {isSearching ? (
        <PosHandheldResults
          items={items} query={parsed.term} isSearching={!isOffline && (!isCurrent || resultsQuery.isFetching)}
          cartQtyById={cartQtyById} currencyPrefix={currencyPrefix}
          onPick={(prod) => {
            cancelActiveSubmission();
            pick(prod);
          }}
        />
      ) : cart}
    </div>
  );
}
