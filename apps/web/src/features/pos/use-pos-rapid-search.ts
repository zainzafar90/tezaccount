import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useDebouncedValue } from '../../app/use-debounced-value';
import { useMastersSearch, type SearchProductHit } from '../masters/masters-search.api';
import { parsePosSearchQuery, type PosCatalogKeyboardHandle } from './pos-keyboard-utils';
import { resolvePosSearchHit } from './pos-product-search';
import { usePendingSearchScope } from './use-pos-pending-search';

const RAPID_PAGE_SIZE = 16;

export interface UsePosRapidSearchParams {
  searchInputRef: RefObject<HTMLInputElement | null>;
  catalogNavRef?: RefObject<PosCatalogKeyboardHandle | null>;
  qtyRefs: RefObject<Map<string, HTMLInputElement | null>>;
  activeRowRef: RefObject<HTMLTableRowElement | null>;
  saleEpoch: number;
  onAdd: (prod: SearchProductHit, qty?: number, saleEpoch?: number) => void;
  onAdjustLastQty?: (delta: number) => void;
  onBeginPendingSearch?: () => number;
  onEndPendingSearch?: (token: number) => void;
}

export function usePosRapidSearch(params: UsePosRapidSearchParams) {
  const { searchInputRef, catalogNavRef, qtyRefs, activeRowRef, saleEpoch, onAdd, onAdjustLastQty, onBeginPendingSearch, onEndPendingSearch } = params;
  const [search, setSearch] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [lastFocusedId, setLastFocusedId] = useState<string | null>(null);
  const pendingScope = usePendingSearchScope(saleEpoch, onBeginPendingSearch, onEndPendingSearch);
  const keyboardNavRef = useRef(false);
  const inputGenRef = useRef(0);
  const searchRef = useRef('');
  const parsed = parsePosSearchQuery(search);
  const debouncedTerm = useDebouncedValue(parsed.term, 120);
  const searchQuery = useMastersSearch<SearchProductHit>('products', debouncedTerm, true, RAPID_PAGE_SIZE, { posSellable: true }, 0);
  const queryMatches = !searchQuery.isPlaceholderData
    && (searchQuery.data?.query.trim().toLowerCase() ?? '') === parsed.term.trim().toLowerCase();
  const catalog = queryMatches ? (searchQuery.data?.items ?? []) : [];
  const activeOptionId = dropdownOpen && catalog.length > 0 ? `pos-rapid-opt-${Math.min(highlightedIndex, catalog.length - 1)}` : undefined;

  useEffect(() => setHighlightedIndex(0), [debouncedTerm]);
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
    setDropdownOpen(true);
    setHighlightedIndex((idx) => (idx + delta + catalog.length) % catalog.length);
  }

  function setSearchValue(next: string, bumpGen = false) {
    if (bumpGen) {
      inputGenRef.current += 1;
    }

    searchRef.current = next;
    setSearch(next);
  }

  function commitProduct(
    prod: SearchProductHit,
    qty: number,
    epoch = saleEpoch,
    clearSearch = true,
    allowFocusTransfer = true,
    expectedGen = ++inputGenRef.current
  ) {
    onAdd(prod, qty, epoch);

    if (clearSearch) {
      setSearchValue('');
      setHighlightedIndex(0);
    }

    if (!allowFocusTransfer) {
      return;
    }

    if (qty > 1) {
      globalThis.requestAnimationFrame(() => {
        if (inputGenRef.current === expectedGen && searchRef.current.length === 0) {
          focusSearchInput();
        }
      });

      return;
    }

    setLastFocusedId(prod.id);
    setDropdownOpen(false);
    globalThis.requestAnimationFrame(() => {
      if (inputGenRef.current !== expectedGen || searchRef.current.length > 0) {
        return;
      }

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
    const submitGen = ++inputGenRef.current;
    const submittedTerm = parsed.term;
    const submittedQty = parsed.qty;
    const needsAsync = Boolean(submittedTerm && (submittedTerm !== debouncedTerm || !queryMatches));
    const pending = pendingScope.begin();

    if (needsAsync) {
      setSearchValue('');
      setHighlightedIndex(0);
    }

    try {
      const hit = await resolvePosSearchHit(catalog, submittedTerm, debouncedTerm, [], highlightedIndex, !queryMatches);

      if (!pending.isCurrent() || !hit) {
        return;
      }

      const allowFocus = !needsAsync || (inputGenRef.current === submitGen && searchRef.current.length === 0);

      commitProduct(hit.product, submittedQty, epoch, !needsAsync, allowFocus, submitGen);
    } finally {
      pending.end();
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

    if (event.key === 'Escape' && (search || dropdownOpen || pendingScope.hasActive())) {
      event.preventDefault();
      pendingScope.cancelAll();

      if (search) {
        setSearchValue('', true);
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
    setSearchValue(next, true);
    setDropdownOpen(true);
  }

  return {
    search, parsed, catalog, dropdownOpen, setDropdownOpen, highlightedIndex, setHighlightedIndex,
    activeOptionId, lastFocusedId, setLastFocusedId, keyboardNavRef,
    focusSearchInput, commitProduct, handleSearchKeyDown, handleSearchChange,
  };
}
