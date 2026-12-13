import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useDebouncedValue } from '../../app/use-debounced-value';
import { Input } from '../../components/ui/input';
import { MultiSelect } from '../../components/ui/multi-select';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { useMastersSearch, type SearchProductHit } from '../masters/masters-search.api';
import { categoryOptionLabel, orderedCategoriesOf } from '../masters/category-options';
import { useCategoryOptions } from '../masters/masters.queries';
import { PosCatalogGrid } from './pos-catalog-grid';
import { cachedPosProductLists, expandCategorySubtree, paginateCachedCatalogPage } from './pos-offline-catalog';
import { runPendingPosScan, type PendingSearchHandle } from './use-pos-pending-search';
import { measureGridColumns, parsePosSearchQuery, stepGridIndex, type GridNavDirection, type PosCatalogKeyboardHandle } from './pos-keyboard-utils';

export interface PosCatalogPanelProps {
  cartQtyById: ReadonlyMap<string, number>; currencyPrefix: string; isOffline?: boolean;
  searchInputRef?: RefObject<HTMLInputElement | null>; catalogNavRef?: RefObject<PosCatalogKeyboardHandle | null>;
  saleEpoch: number; pendingSearch?: PendingSearchHandle; onReserveSeq?: () => number;
  onAdd: (prod: SearchProductHit, qty?: number, saleEpoch?: number, scanSeq?: number) => boolean | void;
  onAdjustLastQty?: (delta: number) => void;
}

const POS_PAGE_SIZE = 24;

export function PosCatalogPanel({
  cartQtyById, currencyPrefix, isOffline = false, searchInputRef, catalogNavRef, saleEpoch, pendingSearch, onReserveSeq, onAdd, onAdjustLastQty,
}: PosCatalogPanelProps) {
  const { t } = useTranslation('pos');
  const qc = useQueryClient();
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [search, setSearch] = useState('');
  const searchRef = useRef('');
  const userMovedSelectionRef = useRef(false);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [searchFocused, setSearchFocused] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [flashSeq, setFlashSeq] = useState<{ id: string; seq: number } | null>(null);
  const parsed = parsePosSearchQuery(search);
  const debouncedTerm = useDebouncedValue(parsed.term, 150);

  const mastersCatsQuery = useCategoryOptions();
  const allCategories = mastersCatsQuery.data?.categories ?? [];
  const activeCategories = orderedCategoriesOf(allCategories).filter((c) => c.status === 'active');
  const expandedCategoryIds = expandCategorySubtree(categoryIds, allCategories);
  const catalogQuery = useMastersSearch<SearchProductHit>('products', debouncedTerm, !isOffline, POS_PAGE_SIZE, { posSellable: true, categoryIds }, page * POS_PAGE_SIZE);
  const queryMatches = !isOffline && !catalogQuery.isPlaceholderData
    && (catalogQuery.data?.query.trim().toLowerCase() ?? '') === parsed.term.trim().toLowerCase();
  const cachedLists = cachedPosProductLists(qc);
  const offlinePage = isOffline ? paginateCachedCatalogPage(cachedLists, parsed.term, POS_PAGE_SIZE, page, expandedCategoryIds) : null;
  const activePage = offlinePage ? offlinePage.activePage : page;
  const catalog = offlinePage ? offlinePage.items : (catalogQuery.data?.items ?? []);
  const totalCatalog = offlinePage ? offlinePage.total : (catalogQuery.data?.total ?? catalog.length);

  useEffect(() => {
    setPage(0);
    setHighlightedIndex(0);
    userMovedSelectionRef.current = false;
  }, [debouncedTerm, categoryIds]);
  useEffect(() => searchInputRef?.current?.focus(), [saleEpoch, searchInputRef]);

  function setSearchValue(next: string) {
    userMovedSelectionRef.current = false;
    searchRef.current = next;
    setSearch(next);
  }

  function commitAdd(prod: SearchProductHit, qty: number, clearInput: boolean, epoch = saleEpoch, scanSeq?: number) {
    if (onAdd(prod, qty, epoch, scanSeq) === false) {
      return;
    }

    setFlashSeq((prev) => ({ id: prod.id, seq: (prev?.seq ?? 0) + 1 }));

    if (clearInput) {
      setSearchValue('');
      setHighlightedIndex(0);
    }
  }

  function moveHighlight(dir: GridNavDirection) {
    if (catalog.length === 0) {
      return;
    }

    const cols = search ? 1 : measureGridColumns(gridRef.current);

    userMovedSelectionRef.current = true;
    setHighlightedIndex((idx) => stepGridIndex(idx, catalog.length, cols, dir));
    searchInputRef?.current?.focus({ preventScroll: true });
  }

  async function submitSearchAdd() {
    const epoch = saleEpoch;
    const submittedQty = parsed.qty;
    const scanSeq = onReserveSeq?.();
    const submittedRaw = searchRef.current;
    const submittedTerm = parsed.term;
    const preferPickIndex = userMovedSelectionRef.current;
    const isStale = !isOffline && !queryMatches;
    const needsAsync = Boolean(submittedTerm && !isOffline && (submittedTerm !== debouncedTerm || isStale));

    if (needsAsync) {
      setSearchValue('');
      setHighlightedIndex(0);
    }

    const hit = await runPendingPosScan({
      items: catalog, term: submittedTerm, debouncedTerm, categoryIds, pickIndex: highlightedIndex, isStale,
      options: { preferPickIndex, isOffline, cachedLists, offlineCategoryIds: expandedCategoryIds }, pendingSearch,
      onUnavailable: () => {
        if (!searchRef.current) {
          setSearchValue(submittedRaw);
        }

        toast.error(t('rapid.scanUnavailable', { term: submittedTerm }));
      },
    });

    if (hit) {
      commitAdd(hit.product, submittedQty, !needsAsync && (hit.matchedTerm || Boolean(submittedRaw)), epoch, scanSeq);
    }
  }

  if (catalogNavRef) {
    catalogNavRef.current = {
      move: moveHighlight,
      addHighlighted: () => void submitSearchAdd(),
      typeChar: (ch: string) => {
        searchInputRef?.current?.focus({ preventScroll: true });
        setSearchValue(searchRef.current + ch);
      },
      hasSearchText: () => searchRef.current.length > 0,
    };
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }

    if (event.key === 'Escape' && (search || pendingSearch?.hasActive())) {
      event.preventDefault();
      pendingSearch?.cancelAll();
      setSearchValue('');
      setHighlightedIndex(0);

      return;
    }

    if (!search && !pendingSearch?.hasActive() && !event.ctrlKey && !event.metaKey && !event.altKey && (event.key === '+' || event.key === '=' || event.key === '-')) {
      event.preventDefault();
      onAdjustLastQty?.(event.key === '-' ? -1 : 1);

      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || (!search && (event.key === 'ArrowLeft' || event.key === 'ArrowRight'))) {
      event.preventDefault();
      const dirMap = { ArrowDown: 'down', ArrowUp: 'up', ArrowLeft: 'left', ArrowRight: 'right' } as const;

      moveHighlight(dirMap[event.key as keyof typeof dirMap]);

      return;
    }

    if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      void submitSearchAdd();
    }
  }

  const activeIndex = searchFocused && catalog.length > 0
    ? Math.min(highlightedIndex, catalog.length - 1)
    : -1;

  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-3 @container">
      <div className="flex shrink-0 flex-row gap-2">
        <div className="relative flex-1">
          <Input
            ref={searchInputRef} data-pos-search="true" placeholder={t('page.searchPlaceholder')}
            value={search} onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)}
            onKeyDown={handleSearchKeyDown}
            onChange={(e) => setSearchValue(e.target.value)}
            className={parsed.qty > 1 ? 'pe-12' : undefined}
          />
          {parsed.qty > 1 && (
            <div className="pointer-events-none absolute inset-y-0 end-2.5 flex items-center">
              <span className="font-mono-num rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-bold text-white">×{parsed.qty}</span>
            </div>
          )}
        </div>
        {activeCategories.length > 0 && (
          <MultiSelect
            ariaLabel={t('page.categoryAria')} allLabel={t('page.allCategories')}
            countLabel={(count) => t('page.categoriesCount', { count })} clearLabel={t('page.clearCategories')}
            searchPlaceholder={t('page.searchCategories')} value={categoryIds} className="w-52"
            options={activeCategories.map((c) => ({ value: c.id, label: categoryOptionLabel(c) }))} onChange={setCategoryIds}
          />
        )}
      </div>
      <div data-pos-catalog-scroll="true" tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pe-1">
        <PosCatalogGrid
          gridRef={gridRef} catalog={catalog} cartQtyById={cartQtyById} currencyPrefix={currencyPrefix}
          highlightedIndex={activeIndex} externalFlash={flashSeq}
          onAdd={(prod) => commitAdd(prod, parsed.qty, parsed.qty > 1)}
        />
      </div>
      <div className="shrink-0">
        <PaginationBar page={activePage} pageSize={POS_PAGE_SIZE} total={totalCatalog} onPageChange={setPage} />
      </div>
    </div>
  );
}
