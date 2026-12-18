import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import type { FiscalMode, MemberLockRecord, SetMemberLocks, UpdateOrganizationProfileInput } from '@tezaccount/shared';
import { requestJson } from '../../app/http-client';
import { queryKeys } from '../../app/query-keys';
import type { GovernanceMemberDto } from '../governance/governance.api';

export interface OrganizationProfileDto {
  id: string;
  name: string;
  slug: string;
  legalName: string;
  ntn: string;
  stn: string;
  address: string;
  phone: string;
  email: string;
  logoUrl: string;
  baseCurrency: string;
  timezone: string;
  fiscalYearEndMmdd: string;
  fiscalMode: FiscalMode;
  fbrPosId: string;
  businessUnitLabel: string;
}

export interface BranchDto {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  address: string | null;
  isDefault: boolean;
  status: string;
}

export interface BranchUpdateInput {
  name?: string;
  phone?: string;
  address?: string;
  isDefault?: boolean;
  status?: 'active' | 'inactive';
}

export type BranchCreateInput = Required<Pick<BranchUpdateInput, 'name' | 'phone' | 'address' | 'isDefault'>> & { code: string };

const ORG_PATH = '/api/settings/organization';
const BRANCHES_PATH = '/api/organization/branches';
const LOCKS_PATH = '/api/governance/members/lock-dates';
const BRANCHES_KEY = ['organization-branches'] as const;

export function useOrganizationProfile(enabled = true) {
  return useTenantQuery({
    queryKey: queryKeys.orgProfile,
    branchScoped: false,
    queryFn: () => requestJson<OrganizationProfileDto>(ORG_PATH),
    enabled,
  });
}

export function useUpdateOrganizationProfileMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: UpdateOrganizationProfileInput) => requestJson<{ ok: boolean; organization: OrganizationProfileDto }>(ORG_PATH, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
    onSuccess: () => {
      for (const queryKey of [queryKeys.orgProfile, queryKeys.session, queryKeys.khata, queryKeys.dashboardRoot, queryKeys.taxOverview]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });
}

export function useBranchesQuery() {
  return useTenantQuery({
    queryKey: BRANCHES_KEY,
    branchScoped: false,
    queryFn: () => requestJson<{ branches: BranchDto[] }>(BRANCHES_PATH, { branchId: null }),
  });
}

function useBranchMutation<V>(path: (vars: V) => string, method: 'POST' | 'PATCH', body: (vars: V) => unknown) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (vars: V) => requestJson<{ ok: boolean }>(path(vars), { method, branchId: null, body: JSON.stringify(body(vars)) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: BRANCHES_KEY });
      void qc.invalidateQueries({ queryKey: queryKeys.shellSummary });
      void qc.invalidateQueries({ queryKey: queryKeys.khata });
    },
  });
}

export function useCreateBranchMutation() {
  return useBranchMutation<BranchCreateInput>(() => BRANCHES_PATH, 'POST', (payload) => payload);
}

export function useUpdateBranchMutation() {
  return useBranchMutation<{ id: string; payload: BranchUpdateInput }>((vars) => `${BRANCHES_PATH}/${vars.id}`, 'PATCH', (vars) => vars.payload);
}

export function lockSnapshot(member: GovernanceMemberDto): SetMemberLocks['members'][number] {
  const { policyId, lockMode, fixedLockDate, rollingUnlockDays } = member;

  return { policyId, lockMode, fixedLockDate, rollingUnlockDays };
}

export function useSetMemberLocks() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (input: SetMemberLocks) => requestJson<{ changed: number }>(LOCKS_PATH, {
      method: 'PATCH', body: JSON.stringify(input),
    }),
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.governanceOverview }),
  });
}

export function useLockHistory(policyId: string, page: number) {
  const params = new URLSearchParams({ offset: String(page * 20) });

  if (policyId) {
    params.set('policyId', policyId);
  }

  return useTenantQuery({
    queryKey: [...queryKeys.governanceOverview, 'lock-dates', policyId, page],
    queryFn: ({ signal }) => requestJson<{ rows: MemberLockRecord[]; total: number }>(`${LOCKS_PATH}?${params}`, { signal }),
    retry: false,
  });
}
