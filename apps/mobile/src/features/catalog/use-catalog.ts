import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { queryKeys } from '../../core/query-keys';
import { fetchCatalog, readCachedCatalog } from './catalog.api';
import { buildCatalogIndex } from './catalog-search';
import { applyLocalSaleStock, type StockSaleRef } from './catalog-stock';

export function useCatalog(organizationId: string, sales?: readonly StockSaleRef[]) {
  const query = useQuery({
    queryKey: queryKeys.catalog(organizationId),
    queryFn: () => fetchCatalog(organizationId),
    initialData: () => readCachedCatalog(organizationId),
    initialDataUpdatedAt: 0,
    staleTime: 5 * 60_000,
  });
  const products = useMemo(
    () => applyLocalSaleStock(query.data?.products ?? [], sales ?? [], query.data?.savedAt ?? 0),
    [query.data, sales]
  );
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const index = useMemo(() => buildCatalogIndex(products), [products]);

  return { products, byId, index, snapshot: query.data, isFetching: query.isFetching, error: query.error, refetch: query.refetch };
}
