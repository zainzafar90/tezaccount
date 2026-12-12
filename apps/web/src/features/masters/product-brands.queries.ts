import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AssignProductBrandInput, SaveProductBrandInput } from '@tezaccount/shared';
import { requestJson } from '../../app/http-client';
import { queryKeys } from '../../app/query-keys';

export interface ProductBrand {
  id: string;
  name: string;
  active: boolean;
  version: number;
  commissionRateBps?: number | null;
}

interface BrandDirectory {
  brands: ProductBrand[];
  canManage: boolean;
  canAssign: boolean;
}

export function useProductBrands(enabled = true) {
  return useQuery({
    queryKey: [...queryKeys.masters, 'brands'],
    queryFn: ({ signal }) => requestJson<BrandDirectory>('/api/masters/brands', { signal }),
    enabled,
  });
}

export function useBrandMutation() {
  const client = useQueryClient();

  const saving = useRef(false);
  const retry = useRef<{ body: string; key: string } | null>(null);
  const mutation = useMutation({
    mutationFn: ({ body, key, path }: { body: string; key: string; path: string }) =>
      requestJson(path, { method: 'POST', headers: { 'Idempotency-Key': key }, body }),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.masters }),
  });

  async function save(input: SaveProductBrandInput | AssignProductBrandInput) {
    if (saving.current) {
      return false;
    }

    const body = JSON.stringify(input);
    const path = 'codes' in input ? '/api/masters/brands/assign' : '/api/masters/brands';

    if (retry.current?.body !== body) {
      retry.current = { body, key: crypto.randomUUID() };
    }

    saving.current = true;

    try {
      await mutation.mutateAsync({ ...retry.current, path });
      retry.current = null;

      return true;
    } finally {
      saving.current = false;
    }
  }

  return { isPending: mutation.isPending, save };
}
