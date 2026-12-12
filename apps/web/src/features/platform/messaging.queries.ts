import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CURRENCY_BY_CODE, minorStringToBigInt, minorToDecimalString,
  type MessageChannel, type MessageHistory, type MessagingCenter } from '@tezaccount/shared';
import { toast } from 'sonner';
import { requestJson } from '../../app/http-client';
import { queryKeys } from '../../app/query-keys';
import { apiErrorMessage } from '../../app/api-error-message';

const path = '/api/platform/messaging';
const key = [...queryKeys.platformOverview, 'messaging'];

export function messagePrice(currency: string, minor: string) {
  const scale = CURRENCY_BY_CODE.get(currency)?.minorDigits ?? 2;

  return currency + ' ' + minorToDecimalString(minorStringToBigInt(minor), scale);
}

export function useMessageCenter() {
  return useQuery({
    queryKey: key, queryFn: ({ signal }) => requestJson<MessagingCenter>(path, { signal }),
    gcTime: 0, retry: false,
  });
}

export function useMessageHistory(channel: MessageChannel, page: number) {
  const url = path + '/history?channel=' + channel + '&offset=' + page * 25;

  return useQuery({
    queryKey: [...key, channel, page], queryFn: ({ signal }) => requestJson<MessageHistory>(url, { signal }),
    gcTime: 0, retry: false,
  });
}

export function useMessageUpdate(action: 'terms' | 'entries' | 'preferences', onDone: () => void) {
  const { t } = useTranslation('platform');
  const client = useQueryClient();
  const retry = useRef<{ body: string; id: string } | null>(null);
  const active = useRef(false);
  const mutation = useMutation({
    mutationFn: async (payload: object) => {
      const body = JSON.stringify(payload);

      if (!retry.current || retry.current.body !== body) {
        retry.current = { body, id: crypto.randomUUID() };
      }

      return requestJson(path + '/' + action, {
        method: 'POST', headers: { 'Idempotency-Key': retry.current.id }, body,
      });
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: key });
      retry.current = null;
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
      mutation.mutate(payload);
    }
  }

  return { mutate, isPending: mutation.isPending };
}
