import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import { useTranslation } from 'react-i18next';
import { CURRENCY_BY_CODE, minorStringToBigInt, minorToDecimalString,
  type MessageChannel, type MessageHistory, type MessagingCenter } from '@tezaccount/shared';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { requestJson } from '../../app/http-client';
import { idempotencyHeaders, useIdempotentMutation } from '../../app/idempotent-mutation';
import { invalidateLedgerQueries, queryKeys } from '../../app/query-keys';

export interface PlatformOverviewResponse {
  subscription: { planCode: string; planName: string; billingCycle: string; enabledAddons: string[] };
  plans: Array<{ id: string; code: string; name: string; monthlyPrice: number; annualPrice: number; maxUsers: number; maxLocations: number }>;
  integrations: Array<{ id: string; provider: string; displayName: string; enabled: boolean; status: string; hasWebhookSecret: boolean; lastSyncedAt: string | null }>;
  outboundMessages: Array<{ id: string; channel: string; recipient: string; subject: string | null; status: string; createdAt: string }>;
  importBatches: Array<{ id: string; entityType: string; sourceFormat: string; status: string; totalRows: number; importedRows: number; skippedRows: number; createdAt: string }>;
  portalPayments: Array<{ id: string; customerName: string; provider: string; referenceNo: string; amount: number; status: string; createdAt: string }>;
}

export function fetchPlatformOverview(): Promise<PlatformOverviewResponse> {
  return requestJson<PlatformOverviewResponse>('/api/platform/overview');
}

function postPlatform(path: string, payload: object) {
  return requestJson('/api/platform/' + path, { method: 'POST', body: JSON.stringify(payload) });
}

export interface ImportBatchResult {
  totalRows: number;
  importedRows: number;
  skippedRows: number;
  dryRun: boolean;
  errors: Array<{ row: number; reason: string }>;
}

export function runOctalImport(payload: Record<string, unknown> & { idempotencyKey?: string }) {
  const { idempotencyKey, ...body } = payload;
  const headers: Record<string, string> = {};

  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  return requestJson<{ ok: boolean; import: ImportBatchResult }>(
    '/api/platform/import',
    { method: 'POST', headers, body: JSON.stringify(body) }
  );
}

export function usePlatformOverview() {
  return useTenantQuery({
    queryKey: queryKeys.platformOverview,
    queryFn: fetchPlatformOverview,
    branchScoped: false,
  });
}

export function usePlatformMutations(
  onDone: (msg: string, keepDrawerOpen?: boolean) => void,
  onErr: (msg: string) => void
) {
  const { t } = useTranslation('platform');
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: queryKeys.platformOverview });
    void qc.invalidateQueries({ queryKey: queryKeys.reportsCatalog });
    invalidateLedgerQueries(qc);
  };

  const simple = (path: string, message: string) => ({
    mutationFn: (payload: object) => postPlatform(path, payload),
    onSuccess: () => {
      refresh();
      onDone(message);
    },
    onError: (e: Error) => onErr(apiErrorMessage(e)),
  });

  return {
    updatePlan: useMutation(simple('plan', t('toast.planUpdated'))),
    toggleAddon: useMutation(simple('addons', t('toast.addonUpdated'))),
    saveIntegration: useMutation(simple('integrations', t('toast.integrationSaved'))),
    importData: useMutation({
      mutationFn: runOctalImport,
      onSuccess: (res) => {
        refresh();
        onDone(
          res.import.dryRun
            ? t('toast.dryRun', { imported: res.import.importedRows, total: res.import.totalRows })
            : t('toast.imported', { count: res.import.importedRows }),
          res.import.dryRun
        );
      },
      onError: (e: Error) => onErr(apiErrorMessage(e)),
    }),
  };
}

const messagingPath = '/api/platform/messaging';
const key = [...queryKeys.platformOverview, 'messaging'];

export function messagePrice(currency: string, minor: string) {
  const scale = CURRENCY_BY_CODE.get(currency)?.minorDigits ?? 2;

  return currency + ' ' + minorToDecimalString(minorStringToBigInt(minor), scale);
}

export function useMessageCenter() {
  return useTenantQuery({
    queryKey: key, queryFn: ({ signal }) => requestJson<MessagingCenter>(messagingPath, { signal }),
    gcTime: 0, retry: false,
  });
}

export function useMessageHistory(channel: MessageChannel, page: number) {
  const url = messagingPath + '/history?channel=' + channel + '&offset=' + page * 25;

  return useTenantQuery({
    queryKey: [...key, channel, page], queryFn: ({ signal }) => requestJson<MessageHistory>(url, { signal }),
    gcTime: 0, retry: false,
  });
}

export function useMessageUpdate(action: 'terms' | 'entries' | 'preferences', onDone: () => void) {
  const { t } = useTranslation('platform');
  const client = useQueryClient();
  const active = useRef(false);
  const mutation = useIdempotentMutation({
    idempotencyScope: 'platform:messaging',
    mutationFn: ({ target, payload }: { target: 'terms' | 'entries' | 'preferences'; payload: object }, keyId: string) =>
      requestJson(messagingPath + '/' + target, {
        method: 'POST', headers: idempotencyHeaders(keyId), body: JSON.stringify(payload),
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: key });
      toast.success(t('messaging.saved'));
      onDone();
    },
    onError: (error: Error) => toast.error(apiErrorMessage(error)),
    onSettled: () => {
      active.current = false;
    },
  });

  function mutate(payload: object) {
    if (!active.current) {
      active.current = true;
      mutation.mutate({ target: action, payload });
    }
  }

  return { mutate, isPending: mutation.isPending };
}
