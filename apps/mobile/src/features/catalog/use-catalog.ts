import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { queryKeys } from '../../core/query-keys';
import { fetchCatalog, readCachedCatalog } from './catalog.api';
import { buildCatalogIndex } from './catalog-search';

export function useCatalog(organizationId: string) {
  const query = useQuery({
    queryKey: queryKeys.catalog(organizationId),
    queryFn: () => fetchCatalog(organizationId),
    initialData: () => readCachedCatalog(organizationId),
    initialDataUpdatedAt: 0,
    staleTime: 5 * 60_000,
  });
  const index = useMemo(() => buildCatalogIndex(query.data?.products ?? []), [query.data]);

  return { index, snapshot: query.data, isFetching: query.isFetching, error: query.error, refetch: query.refetch };
}
