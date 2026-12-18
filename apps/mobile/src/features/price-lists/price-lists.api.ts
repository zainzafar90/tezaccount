import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { requestJson } from '../../core/http-client';
import { queryKeys } from '../../core/query-keys';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import {
  nextPageOffset,
  priceListCustomersPath,
  priceListCustomersSchema,
  priceListDetailPath,
  priceListDetailSchema,
  priceListProductsPath,
  priceListProductsSchema,
  priceListsOverviewSchema,
  priceListsPath,
} from './price-lists-register';

const validId = z.string().uuid();

export function usePriceLists(search: string) {
  const { scope, session, online } = useWorkspace();
  const access = accessFor(session);
  const q = search.trim();

  return useInfiniteQuery({
    queryKey: queryKeys.register(scope, 'price-lists', q),
    enabled: online && access.priceLists,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => requestJson(priceListsPath(q, pageParam), priceListsOverviewSchema),
    getNextPageParam: (page, _pages, offset) => nextPageOffset(page.priceLists.length, page.total, offset),
  });
}

export function usePriceListDetail(priceListId: string) {
  const { scope, session, online } = useWorkspace();
  const access = accessFor(session);
  const valid = validId.safeParse(priceListId).success;

  return useQuery({
    queryKey: queryKeys.register(scope, 'price-list', priceListId),
    enabled: online && access.priceLists && valid,
    queryFn: async () => {
      const { priceList } = await requestJson(priceListDetailPath(priceListId), priceListDetailSchema);

      return priceList;
    },
  });
}

export function usePriceListRates(priceListId: string, search: string, enabled: boolean) {
  const { scope, session, online } = useWorkspace();
  const access = accessFor(session);
  const valid = validId.safeParse(priceListId).success;
  const q = search.trim();

  return useInfiniteQuery({
    queryKey: queryKeys.register(scope, 'price-list-products', priceListId, q),
    enabled: enabled && online && access.priceLists && valid,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => requestJson(priceListProductsPath(priceListId, q, pageParam), priceListProductsSchema),
    getNextPageParam: (page, _pages, offset) => nextPageOffset(page.products.length, page.total, offset),
  });
}

export function usePriceListCustomers(priceListId: string, search: string, enabled: boolean) {
  const { scope, session, online } = useWorkspace();
  const access = accessFor(session);
  const valid = validId.safeParse(priceListId).success;
  const q = search.trim();

  return useInfiniteQuery({
    queryKey: queryKeys.register(scope, 'price-list-customers', priceListId, q),
    enabled: enabled && online && access.priceLists && valid,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => requestJson(priceListCustomersPath(priceListId, q, pageParam), priceListCustomersSchema),
    getNextPageParam: (page, _pages, offset) => nextPageOffset(page.customers.length, page.total, offset),
  });
}
