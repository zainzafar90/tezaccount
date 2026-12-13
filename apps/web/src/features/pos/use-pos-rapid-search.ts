import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useDebouncedValue } from '../../app/use-debounced-value';
import { useMastersSearch, type SearchProductHit } from '../masters/masters-search.api';
import { canMovePosFocus, parsePosSearchQuery, schedulePosFocus, type PosCatalogKeyboardHandle } from './pos-keyboard-utils';
import { cachedPosProductLists, searchCachedProducts } from './pos-offline-catalog';
import { runPendingPosScan, type PendingSearchHandle } from './use-pos-pending-search';

const RAPID_PAGE_SIZE = 16;

export interface UsePosRapidSearchParams {
  searchInputRef: RefObject<HTMLInputElement | null>;
  catalogNavRef?: RefObject<PosCatalogKeyboardHandle | null>;
  qtyRefs: RefObject<Map<string, HTMLInputElement | null>>;
  activeRowRef: RefObject<HTMLTableRowElement | null>;
  saleEpoch: number; isOffline?: boolean; pendingSearch?: PendingSearchHandle;
  onReserveSeq?: () => number;
  onAdd: (prod: SearchProductHit, qty?: number, saleEpoch?: number, scanSeq?: number) => boolean | void;
  onAdjustLastQty?: (delta: number) => void;
}

export function usePosRapidSearch(params: UsePosRapidSearchParams) {
  const { searchInputRef, catalogNavRef, qtyRefs, activeRowRef, saleEpoch, isOffline = false, pendingSearch, onReserveSeq, onAdd, onAdjustLastQty } = params;
  const { t } = useTranslation('pos');
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [lastFocusedId, setLastFocusedId] = useState<string | null>(null);
  const keyboardNavRef = useRef(false);
  const userMovedSelectionRef = useRef(false);
  const inputGenRef = useRef(0);
  const searchRef = useRef('');
  const parsed = parsePosSearchQuery(search);
  const debouncedTerm = useDebouncedValue(parsed.term, 120);
  const searchQuery = useMastersSearch<SearchProductHit>('products', debouncedTerm, !isOffline, RAPID_PAGE_SIZE, { posSellable: true }, 0);
  const queryMatches = !isOffline && !searchQuery.isPlaceholderData && (searchQuery.data?.query.trim().toLowerCase() ?? '') === parsed.term.trim().toLowerCase();
  const cachedLists = cachedPosProductLists(qc);
  const liveItems = queryMatches ? (searchQuery.data?.items ?? []) : [];
  const catalog = isOffline ? searchCachedProducts(cachedLists, parsed.term, RAPID_PAGE_SIZE) : liveItems;
  const activeOptionId = dropdownOpen && catalog.length > 0 ? `pos-rapid-opt-${Math.min(highlightedIndex, catalog.length - 1)}` : undefined;

  useEffect(() => {
    setHighlightedIndex(0);
    userMovedSelectionRef.current = false;
  }, [debouncedTerm]);
  useEffect(() => setLastFocusedId(null), [saleEpoch]);
  useEffect(() => searchInputRef.current?.focus(), [searchInputRef]);

  function focusSearchInput() {
    setLastFocusedId(null);
    searchInputRef.current?.focus();
    setDropdownOpen(true);
    activeRowRef.current?.scrollIntoView({ block: 'nearest' });
  }

  function stepHighlight(delta: number) {
    if (catalog.length === 0) {
      return;
    }

    keyboardNavRef.current = true;
    userMovedSelectionRef.current = true;
    setDropdownOpen(true);
    setHighlightedIndex((idx) => (idx + delta + catalog.length) % catalog.length);
  }

  function setSearchValue(next: string, bumpGen = false) {
    if (bumpGen) {
      inputGenRef.current += 1;
      userMovedSelectionRef.current = false;
    }

    searchRef.current = next;
    setSearch(next);
  }

  function commitProduct(prod: SearchProductHit, qty: number, epoch = saleEpoch, clearSearch = true, focusQty = true, expectedGen = ++inputGenRef.current, scanSeq?: number) {
    if (onAdd(prod, qty, epoch, scanSeq) === false) {
      return;
    }

    if (clearSearch) {
      setSearchValue('');
      setHighlightedIndex(0);
    }

    const canFocus = () => inputGenRef.current === expectedGen && !searchRef.current && canMovePosFocus(searchInputRef.current);

    if (!focusQty || qty > 1) {
      schedulePosFocus(canFocus, () => searchInputRef.current?.focus());

      return;
    }

    setLastFocusedId(prod.id);
    setDropdownOpen(false);
    schedulePosFocus(canFocus, () => {
      const qtyEl = qtyRefs.current.get(prod.id);

      if (qtyEl) {
        qtyEl.focus();
        qtyEl.select();
      } else {
        focusSearchInput();
      }
    });
  }

  async function submitSearchAdd() {
    const submittedTerm = parsed.term;

    if (!submittedTerm && !dropdownOpen) {
      return;
    }

    const epoch = saleEpoch;
    const submittedQty = parsed.qty;
    const scanSeq = onReserveSeq?.();
    const submitGen = ++inputGenRef.current;
    const submittedRaw = searchRef.current;
    const isStale = !isOffline && !queryMatches;
    const needsAsync = Boolean(submittedTerm && !isOffline && (submittedTerm !== debouncedTerm || isStale));

    if (needsAsync) {
      setSearchValue('');
      setHighlightedIndex(0);
    }

    const hit = await runPendingPosScan({
      items: catalog, term: submittedTerm, debouncedTerm, categoryIds: [], pickIndex: highlightedIndex, isStale,
      options: { preferPickIndex: userMovedSelectionRef.current, isOffline, cachedLists }, pendingSearch,
      onUnavailable: () => {
        if (inputGenRef.current === submitGen && !searchRef.current) {
          setSearchValue(submittedRaw);
        }

        toast.error(t('rapid.scanUnavailable', { term: submittedTerm }));
      },
    });

    if (hit) {
      const focusQty = !hit.matchedTerm && (!needsAsync || (inputGenRef.current === submitGen && !searchRef.current));

      commitProduct(hit.product, submittedQty, epoch, !needsAsync, focusQty, submitGen, scanSeq);
    }
  }

  if (catalogNavRef) {
    catalogNavRef.current = {
      move: (dir) => {
        stepHighlight(dir === 'up' || dir === 'left' ? -1 : 1);
        searchInputRef.current?.focus({ preventScroll: true });
      },
      addHighlighted: () => void submitSearchAdd(),
      typeChar: (ch) => {
        searchInputRef.current?.focus({ preventScroll: true });
        setDropdownOpen(true);
        setSearchValue(searchRef.current + ch, true);
      },
      hasSearchText: () => searchRef.current.length > 0,
    };
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }

    if (event.key === 'Escape' && (search || dropdownOpen || pendingSearch?.hasActive())) {
      event.preventDefault();
      pendingSearch?.cancelAll();

      if (search) {
        setSearchValue('', true);
        setHighlightedIndex(0);
      } else {
        setDropdownOpen(false);
      }

      return;
    }

    const unmodified = !event.ctrlKey && !event.metaKey && !event.altKey;

    if (!search && !pendingSearch?.hasActive() && unmodified && (event.key === '+' || event.key === '=' || event.key === '-')) {
      event.preventDefault();
      onAdjustLastQty?.(event.key === '-' ? -1 : 1);

      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      stepHighlight(event.key === 'ArrowDown' ? 1 : -1);

      return;
    }

    if (event.key === 'Enter' && unmodified && !event.shiftKey) {
      event.preventDefault();
      void submitSearchAdd();
    }
  }

  return {
    search, parsed, catalog, dropdownOpen, setDropdownOpen, highlightedIndex, setHighlightedIndex, activeOptionId,
    lastFocusedId, setLastFocusedId, keyboardNavRef, focusSearchInput, commitProduct, handleSearchKeyDown,
    handleSearchChange: (next: string) => {
      setSearchValue(next, true);
      setDropdownOpen(true);
    },
  };
}
