import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { requestJson } from '../../app/http-client';
import { resetSessionScopedCache } from '../auth/auth.queries';

export interface AccessibleOrganizationDto {
  id: string;
  name: string;
  slug: string;
  baseCurrency: string;
  roleName: string;
  isOrgAdmin: boolean;
  isActive: boolean;
}

export function fetchUserOrganizations(): Promise<{ organizations: AccessibleOrganizationDto[] }> {
  return requestJson<{ organizations: AccessibleOrganizationDto[] }>('/api/session/organizations');
}

export function switchActiveOrganization(organizationId: string): Promise<{ ok: boolean; organizationId: string }> {
  return requestJson<{ ok: boolean; organizationId: string }>('/api/session/active-organization', {
    method: 'POST',
    body: JSON.stringify({ organizationId }),
  });
}

export function useUserOrganizationsQuery(enabled = true) {
  return useQuery({
    queryKey: ['session-organizations'] as const,
    queryFn: fetchUserOrganizations,
    enabled,
    staleTime: 60_000,
  });
}

export function useSwitchOrganizationMutation() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (organizationId: string) => switchActiveOrganization(organizationId),
    onSuccess: () => {
      resetSessionScopedCache(qc);
    },
  });
}
