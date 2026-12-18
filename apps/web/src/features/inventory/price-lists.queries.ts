import { useEffect } from 'react';
import { keepPreviousData, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import { queryKeys } from '../../app/query-keys';
import { useUrlParam } from '../../app/url-state';
import { useDebouncedValue } from '../../app/use-debounced-value';
import {
  assignPriceListCustomersApi,
  createPriceListApi,
  fetchPriceListCustomers,
  fetchPriceListOptions,
  fetchPriceListProducts,
  fetchPriceListsOverview,
  removePriceListRateApi,
  savePriceListRatesApi,
  updatePriceListApi,
  type PriceListPatch,
  type PriceListRateItem,
} from './price-lists.api';

export function usePriceListPage(prefix: string, pageSize: number) {
  const [search, setSearch] = useUrlParam(prefix + 'Search', '');
  const [rawPage, setPage] = useUrlParam(prefix + 'Page', '0');
  const q = useDebouncedValue(search.trim());
  const page = /^\d+$/.test(rawPage) ? Math.min(Number(rawPage), Math.floor(1_000_000 / pageSize)) : 0;

  function onSearch(value: string) {
    setSearch(value);
    setPage('0');
  }

  return {
    search,
    isSearchPending: search.trim() !== q,
    onSearch,
    filter: { q, limit: String(pageSize), offset: String(pageSize * page) },
    pagination: { page, pageSize, onPageChange: (next: number) => setPage(String(next)) },
  };
}

export type PriceListPage = ReturnType<typeof usePriceListPage>;

type BoundedQuery = { data?: { total: number }; isPlaceholderData: boolean };

export function usePriceListPageBounds({ pagination: { page, pageSize, onPageChange } }: PriceListPage, query: BoundedQuery) {
  const total = query.isPlaceholderData ? undefined : query.data?.total;

  useEffect(() => {
    if (total !== undefined && page > 0 && page * pageSize >= total) {
      onPageChange(Math.max(0, Math.ceil(total / pageSize) - 1));
    }
  }, [page, pageSize, total, onPageChange]);
}

function usePriceListInvalidator() {
  const qc = useQueryClient();

  return () => {
    void qc.invalidateQueries({ queryKey: queryKeys.masters });
    void qc.invalidateQueries({ queryKey: queryKeys.salesRegister });
    void qc.invalidateQueries({ queryKey: ['pos-customer-prices'] });
    void qc.invalidateQueries({ queryKey: ['quotation-customer-prices'] });

    return qc.invalidateQueries({ queryKey: queryKeys.priceLists });
  };
}

export function usePriceListsOverview(filter: Record<string, string>, selectedId: string) {
  const params = new URLSearchParams(filter);

  if (selectedId) {
    params.set('selectedId', selectedId);
  }

  const query = params.toString();

  return useTenantQuery({
    queryKey: [...queryKeys.priceLists, 'overview', query],
    queryFn: () => fetchPriceListsOverview(query),
    branchScoped: false,
    placeholderData: keepPreviousData,
  });
}

export function usePriceListOptions() {
  return useTenantQuery({ queryKey: [...queryKeys.priceLists, 'options'], queryFn: fetchPriceListOptions, branchScoped: false });
}

export function usePriceListProducts(id: string, filter: Record<string, string>, customOnly: boolean) {
  const query = new URLSearchParams({ ...filter, customOnly: customOnly ? '1' : '0' }).toString();

  return useTenantQuery({
    queryKey: [...queryKeys.priceLists, id, 'products', query],
    queryFn: () => fetchPriceListProducts(id, query),
    branchScoped: false,
    placeholderData: (previous, last) => last?.queryKey[1] === id ? previous : undefined,
  });
}

export function usePriceListCustomers(id: string, filter: Record<string, string>, assignedOnly = false) {
  const query = new URLSearchParams({ ...filter, assignedOnly: assignedOnly ? '1' : '0' }).toString();

  return useTenantQuery({
    queryKey: [...queryKeys.priceLists, id, 'customers', query],
    queryFn: () => fetchPriceListCustomers(id, query),
    branchScoped: false,
    placeholderData: (previous, last) => last?.queryKey[1] === id ? previous : undefined,
  });
}

export function useCreatePriceListMutation() {
  return useMutation({ mutationFn: createPriceListApi, onSuccess: usePriceListInvalidator() });
}

export function useUpdatePriceListMutation() {
  return useMutation({
    mutationFn: (p: { id: string; payload: PriceListPatch }) => updatePriceListApi(p.id, p.payload),
    onSuccess: usePriceListInvalidator(),
  });
}

export function useSavePriceListRatesMutation() {
  return useMutation({
    mutationFn: (p: { id: string; items: PriceListRateItem[] }) => savePriceListRatesApi(p.id, p.items),
    onSuccess: usePriceListInvalidator(),
  });
}

export function useRemovePriceListRateMutation() {
  return useMutation({
    mutationFn: (p: { id: string; productId: string }) => removePriceListRateApi(p.id, p.productId),
    onSuccess: usePriceListInvalidator(),
  });
}

export function useAssignPriceListCustomersMutation() {
  return useMutation({
    mutationFn: (p: { id: string; customerId: string; assigned: boolean }) => assignPriceListCustomersApi(p.id, p.customerId, p.assigned),
    onSuccess: usePriceListInvalidator(),
  });
}
