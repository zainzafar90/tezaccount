import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import type {
  FxPartyDecision, FxPartyDesk, FxPartyPolicy, FxPartyPreview, FxPartySelection,
  FxPartySubmission, FxPartyType, RunMonthEndRevaluationInput,
} from '@tezaccount/shared';
import { requestJson } from '../../app/http-client';
import { useIdempotentMutation } from '../../app/idempotent-mutation';
import { queryKeys } from '../../app/query-keys';
import { fetchFxExposures, fetchFxOverview, postExchangeRate, postFxRevaluation, postMonthEndRevaluation } from './fx.api';

interface FxResult {
  status: 'posted' | 'pending' | 'rejected';
  batch?: { count: number } | null;
}

function postRequest<T>(payload: T, token?: string) {
  return { method: 'POST', headers: token ? { 'Idempotency-Key': token } : undefined, body: JSON.stringify(payload) };
}

export function useFxOverview() {
  return useTenantQuery({ queryKey: queryKeys.fxOverview, queryFn: ({ signal }) => fetchFxOverview(signal) });
}

export function useFxExposures(asOfDate: string, enabled: boolean) {
  return useTenantQuery({
    queryKey: [...queryKeys.fxExposures, asOfDate],
    queryFn: ({ signal }) => fetchFxExposures(asOfDate, signal),
    enabled,
  });
}

export function useFxMutations() {
  const qc = useQueryClient();
  const invalidate = () => {
    for (const queryKey of [queryKeys.fxOverview, queryKeys.fxExposures, queryKeys.fxParty, ['accounting'], queryKeys.banking]) {
      void qc.invalidateQueries({ queryKey });
    }
  };

  return {
    saveRate: useMutation({ mutationFn: postExchangeRate, onSuccess: invalidate }),
    runRevaluation: useIdempotentMutation({ idempotencyScope: 'fx:revaluation', mutationFn: postFxRevaluation, onSuccess: invalidate }),
    runMonthEndRevaluation: useMutation({ mutationFn: postMonthEndRevaluation, onSuccess: invalidate }),
  };
}

export function usePartyFx(asOfDate: string, partyType: FxPartyType) {
  const params = new URLSearchParams({ partyType, asOfDate });

  return useTenantQuery({
    queryKey: [...queryKeys.fxParty, partyType, asOfDate],
    queryFn: ({ signal }) => requestJson<FxPartyDesk>('/api/fx/party?' + params, { signal }),
    enabled: Boolean(asOfDate),
  });
}

export function useReviewPreview() {
  return useMutation({
    mutationFn: (input: FxPartySelection) => requestJson<FxPartyPreview>('/api/fx/party/preview', postRequest(input)),
  });
}

export function useMonthEndPreview() {
  return useMutation({
    mutationFn: (input: RunMonthEndRevaluationInput) => requestJson<FxPartyPreview>('/api/fx/month-end-preview', postRequest(input)),
  });
}

export function usePartyWrites() {
  const qc = useQueryClient();
  const invalidate = () => Promise.all([
    queryKeys.fxOverview, queryKeys.fxParty, queryKeys.fxExposures, queryKeys.accountingRoot,
    queryKeys.dashboardRoot, queryKeys.banking, queryKeys.khata,
  ].map(queryKey => qc.invalidateQueries({ queryKey })));

  return {
    submit: useMutation({
      mutationFn: ({ input, key }: { input: FxPartySubmission; key: string }) =>
        requestJson<FxResult>('/api/fx/party/submit', postRequest(input, key)),
      onSettled: invalidate,
    }),
    decide: useMutation({
      mutationFn: ({ input, key }: { input: FxPartyDecision; key: string }) =>
        requestJson<FxResult>('/api/fx/party/decide', postRequest(input, key)),
      onSettled: invalidate,
    }),
    policy: useMutation({
      mutationFn: (input: FxPartyPolicy) => requestJson('/api/fx/party/policy', { method: 'PATCH', body: JSON.stringify(input) }),
      onSettled: invalidate,
    }),
  };
}
