import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useMastersSearch, type SearchProductHit } from '../masters/masters-search.api';
import { filterSyncedProducts, paginateSyncedProducts } from '../masters/masters-sync-filter';
import { useSyncedMasters } from '../masters/use-synced-masters';
import { cachedPosProductLists, paginateCachedCatalogPage, searchCachedProducts } from './pos-offline-catalog';

export interface PosProductCatalogParams {
  term: string;
  debouncedTerm: string;
  isOffline: boolean;
  pageSize: number;
  page?: number;
  categoryIds?: string[];
  expandedCategoryIds?: string[];
  searchEnabled?: boolean;
}

export function usePosProductCatalog(params: PosProductCatalogParams) {
  const {
    term,
    debouncedTerm,
    isOffline,
    pageSize,
    page = 0,
    categoryIds,
    expandedCategoryIds = [],
    searchEnabled = true,
  } = params;
  const qc = useQueryClient();
  const synced = useSyncedMasters<SearchProductHit>('products', true);
  const useLocal = synced.ready && !synced.capped;
  const searchOpts = useMemo(
    () => (categoryIds ? { inStockFirst: true, categoryIds } : { inStockFirst: true }),
    [categoryIds]
  );
  const query = useMastersSearch<SearchProductHit>(
    'products',
    debouncedTerm,
    searchEnabled && !isOffline && !useLocal,
    pageSize,
    searchOpts,
    page * pageSize
  );
  const cachedLists = cachedPosProductLists(qc);
  const queryMatches = useLocal
    || (!isOffline
      && !query.isPlaceholderData
      && (query.data?.query?.trim().toLowerCase() ?? '') === term.trim().toLowerCase());

  const localPage = useMemo(
    () => (useLocal
      ? paginateSyncedProducts(synced.items, term, { inStockFirst: true, categoryIds: expandedCategoryIds }, pageSize, page)
      : null),
    [useLocal, synced.items, term, expandedCategoryIds, pageSize, page]
  );

  const offlinePage = !useLocal && isOffline
    ? paginateCachedCatalogPage(cachedLists, term, pageSize, page, expandedCategoryIds)
    : null;

  const activePage = localPage?.activePage ?? offlinePage?.activePage ?? page;
  const items = localPage?.items ?? offlinePage?.items ?? (query.data?.items ?? []);
  const total = localPage?.total ?? offlinePage?.total ?? (query.data?.total ?? items.length);

  function resolveScanItems(scanTerm: string): SearchProductHit[] {
    if (useLocal) {
      return filterSyncedProducts(
        synced.items,
        scanTerm,
        { inStockFirst: true, categoryIds: expandedCategoryIds },
        pageSize
      ).items;
    }

    if (isOffline) {
      return searchCachedProducts(cachedLists, scanTerm, pageSize, expandedCategoryIds);
    }

    return items;
  }

  return {
    useLocal,
    items,
    total,
    activePage,
    queryMatches,
    isFetching: useLocal ? false : query.isFetching,
    cachedLists,
    resolveScanItems,
  };
}
