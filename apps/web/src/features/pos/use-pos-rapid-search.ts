import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useDebouncedValue } from '../../app/use-debounced-value';
import { useMastersSearch, type SearchProductHit } from '../masters/masters-search.api';
import { parsePosSearchQuery, type PosCatalogKeyboardHandle } from './pos-keyboard-utils';
import { resolvePosSearchHit } from './pos-product-search';

const RAPID_PAGE_SIZE = 16;

export interface UsePosRapidSearchParams {
  searchInputRef: RefObject<HTMLInputElement | null>;
  catalogNavRef?: RefObject<PosCatalogKeyboardHandle | null>;
  qtyRefs: RefObject<Map<string, HTMLInputElement | null>>;
  activeRowRef: RefObject<HTMLTableRowElement | null>;
  saleEpoch: number;
  onAdd: (prod: SearchProductHit, qty?: number, saleEpoch?: number) => void;
  onAdjustLastQty?: (delta: number) => void;
  onPendingSearchChange?: (pending: boolean) => void;
}

export function usePosRapidSearch(params: UsePosRapidSearchParams) {
  const { searchInputRef, catalogNavRef, qtyRefs, activeRowRef, saleEpoch, onAdd, onAdjustLastQty, onPendingSearchChange } = params;
  const [search, setSearch] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [lastFocusedId, setLastFocusedId] = useState<string | null>(null);
  const searchGenRef = useRef(0);
  const inFlightRef = useRef(0);
  const keyboardNavRef = useRef(false);
  const parsed = parsePosSearchQuery(search);
  const debouncedTerm = useDebouncedValue(parsed.term, 120);
  const searchQuery = useMastersSearch<SearchProductHit>('products', debouncedTerm, true, RAPID_PAGE_SIZE, { posSellable: true }, 0);
  const queryMatches = !searchQuery.isPlaceholderData
    && (searchQuery.data?.query.trim().toLowerCase() ?? '') === parsed.term.trim().toLowerCase();
  const catalog = queryMatches ? (searchQuery.data?.items ?? []) : [];
  const activeOptionId = dropdownOpen && catalog.length > 0 ? `pos-rapid-opt-${Math.min(highlightedIndex, catalog.length - 1)}` : undefined;

  useEffect(() => setHighlightedIndex(0), [debouncedTerm]);
  useEffect(() => {
    searchGenRef.current += 1;
    setLastFocusedId(null);
  }, [saleEpoch]);
  useEffect(() => () => {
    searchGenRef.current += 1;
    inFlightRef.current = 0;
    onPendingSearchChange?.(false);
  }, [onPendingSearchChange]);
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
    setDropdownOpen(true);
    setHighlightedIndex((idx) => (idx + delta + catalog.length) % catalog.length);
  }

  function commitProduct(prod: SearchProductHit, qty: number, epoch = saleEpoch) {
    searchGenRef.current += 1;
    onAdd(prod, qty, epoch);
    setSearch('');
    setHighlightedIndex(0);

    if (qty > 1) {
      globalThis.requestAnimationFrame(focusSearchInput);

      return;
    }

    setLastFocusedId(prod.id);
    setDropdownOpen(false);
    globalThis.requestAnimationFrame(() => {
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
    const epoch = saleEpoch;
    const gen = ++searchGenRef.current;

    inFlightRef.current += 1;
    onPendingSearchChange?.(true);

    try {
      const hit = await resolvePosSearchHit(catalog, parsed.term, debouncedTerm, [], highlightedIndex, !queryMatches);

      if (gen !== searchGenRef.current || !hit) {
        return;
      }

      commitProduct(hit.product, parsed.qty, epoch);
    } finally {
      inFlightRef.current = Math.max(0, inFlightRef.current - 1);
      onPendingSearchChange?.(inFlightRef.current > 0);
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
        searchGenRef.current += 1;
        searchInputRef.current?.focus({ preventScroll: true });
        setDropdownOpen(true);
        setSearch((prev) => prev + ch);
      },
      hasSearchText: () => search.length > 0,
    };
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }

    if (event.key === 'Escape' && (search || dropdownOpen)) {
      event.preventDefault();
      searchGenRef.current += 1;

      if (search) {
        setSearch('');
        setHighlightedIndex(0);
      } else {
        setDropdownOpen(false);
      }

      return;
    }

    if (!search && (event.key === '+' || event.key === '=' || event.key === '-')) {
      event.preventDefault();
      onAdjustLastQty?.(event.key === '-' ? -1 : 1);

      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      stepHighlight(event.key === 'ArrowDown' ? 1 : -1);

      return;
    }

    if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      void submitSearchAdd();
    }
  }

  function handleSearchChange(next: string) {
    searchGenRef.current += 1;
    setSearch(next);
    setDropdownOpen(true);
  }

  return {
    search, parsed, catalog, dropdownOpen, setDropdownOpen, highlightedIndex, setHighlightedIndex,
    activeOptionId, lastFocusedId, setLastFocusedId, keyboardNavRef,
    focusSearchInput, commitProduct, handleSearchKeyDown, handleSearchChange,
  };
}
