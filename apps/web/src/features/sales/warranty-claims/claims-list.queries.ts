import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../../app/query-keys';
import { fetchClaimList, type ClaimListParams } from './claims-list.api';

export function useClaimList(params: ClaimListParams, enabled = true) {
  return useQuery({
    queryKey: [...queryKeys.salesClaims, params] as const,
    queryFn: ({ signal }) => fetchClaimList(params, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}
