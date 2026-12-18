import { useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDebouncedValue } from '../../app/use-debounced-value';
import { fetchMastersSearch, useMastersSearch, type SearchProductHit } from '../masters/masters-search.api';
import { isPlainEnter, parsePosSearchQuery, type PosCatalogKeyboardHandle } from './pos-keyboard-utils';
import { pickHandheldHit } from './pos-product-search';
import { PosHandheldResults } from './pos-search-results';
import { usePosProductCatalog } from './use-pos-product-catalog';
import { useEpochSearchDraft, type PendingSearchHandle } from './use-pos-pending-search';

export interface PosHandheldViewProps {
  cartQtyById: ReadonlyMap<string, number>; reservedById?: ReadonlyMap<string, number>; currencyPrefix: string;
  searchInputRef: RefObject<HTMLInputElement | null>; catalogNavRef: RefObject<PosCatalogKeyboardHandle | null>;
  saleEpoch: number; isOffline: boolean; pendingSearch?: PendingSearchHandle; cart: ReactNode;
  onReserveSeq?: () => number;
  onAdd: (prod: SearchProductHit, qty?: number, saleEpoch?: number, scanSeq?: number) => void;
}

const HANDHELD_RESULT_LIMIT = 20;
const POS_IN_STOCK_FIRST = { inStockFirst: true };

export function PosHandheldView(props: PosHandheldViewProps) {
  const { cartQtyById, reservedById, currencyPrefix, searchInputRef, catalogNavRef, saleEpoch, isOffline, pendingSearch, cart, onReserveSeq, onAdd } = props;
  const { t } = useTranslation('pos');
  const { search, searchRef, inputGenRef, setSearchValue } = useEpochSearchDraft(saleEpoch);
  const activeSubmittedGenRef = useRef(-1);
  const activeSubmittedTokenRef = useRef<number | null>(null);
  const parsed = parsePosSearchQuery(search);
  const debouncedTerm = useDebouncedValue(parsed.term, 150);
  const isSearching = parsed.term.length > 0;
  const catalogSource = usePosProductCatalog({
    term: parsed.term, debouncedTerm, isOffline, pageSize: HANDHELD_RESULT_LIMIT, searchEnabled: isSearching, reservedById,
  });
  const { useLocal, queryMatches, isFetching } = catalogSource;

  /* Warm fallback cache when sync is unavailable */
  useMastersSearch<SearchProductHit>('products', '', !isOffline && !useLocal, 40, POS_IN_STOCK_FIRST, 0);
  const isCurrent = isSearching && (useLocal || (debouncedTerm === parsed.term && queryMatches));
  const items = isSearching && (useLocal || isOffline || isCurrent) ? catalogSource.items : [];

  function setSearch(text: string) {
    setSearchValue(text, true);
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

  function pickResult(prod: SearchProductHit) {
    cancelActiveSubmission();
    pick(prod);
  }

  async function submitSearch() {
    const submittedRaw = searchRef.current;
    const submitParsed = parsePosSearchQuery(submittedRaw);

    if (!submitParsed.term) {
      return;
    }

    const scanSeq = onReserveSeq?.();
    const needsAsync = !useLocal && !isOffline && !isCurrent;

    if (needsAsync) {
      setSearch('');
    }

    const submitGen = ++inputGenRef.current;

    activeSubmittedGenRef.current = submitGen;
    const pending = pendingSearch?.begin();

    activeSubmittedTokenRef.current = pending?.token ?? null;

    try {
      const fresh = needsAsync ? await fetchMastersSearch<SearchProductHit>('products', submitParsed.term, 16, 0, POS_IN_STOCK_FIRST).catch(() => null) : null;

      if (pending && !pendingSearch?.isCurrent(pending.cancelEpoch, pending.token)) {
        return;
      }

      const usedOfflineFallback = isOffline || (needsAsync && !fresh);
      const sourceItems = fresh?.items ?? (useLocal || usedOfflineFallback ? catalogSource.resolveScanItems(submitParsed.term) : items);
      const hit = pickHandheldHit(sourceItems, submitParsed.term, usedOfflineFallback);
      const isUnchanged = inputGenRef.current === submitGen && (needsAsync ? searchRef.current === '' : searchRef.current === submittedRaw);

      if (hit) {
        pick(hit, submitParsed.qty, saleEpoch, !needsAsync && isUnchanged, scanSeq);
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

    if (isPlainEnter(event)) {
      event.preventDefault();
      void submitSearch();
    }
  }

  return (
    <div data-pos-handheld="true" className="flex flex-col gap-3">
      <div className="sticky top-[57px] z-20 -mx-3 bg-white/95 px-3 py-2 backdrop-blur dark:bg-zinc-900/95">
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
            ><X className="size-4" /></button>
          )}
        </div>
      </div>

      {isSearching ? (
        <PosHandheldResults
          items={items} query={parsed.term} isSearching={!useLocal && !isOffline && (!isCurrent || isFetching)}
          cartQtyById={cartQtyById} currencyPrefix={currencyPrefix} onPick={pickResult}
        />
      ) : cart}
    </div>
  );
}
