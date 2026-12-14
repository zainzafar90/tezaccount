import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChequeFormat } from '@tezaccount/shared';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../../app/api-error-message';
import { requestJson } from '../../../app/http-client';
import { queryKeys } from '../../../app/query-keys';
import type { ChequeDetails } from './cheque-layout';
import { prepareCheque } from './cheque-leaf';

interface Preview {
  cheque: ChequeDetails;
  version: string;
  requestCount: number;
  recent: { requestedAt: string; reason: string | null }[];
}

export function useChequePrint(cheque: ChequeDetails | undefined, format: ChequeFormat, reason: string, onSettled: () => void) {
  const { t } = useTranslation('banking');
  const frame = useRef<HTMLIFrameElement>(null);
  const leaf = useRef<SVGSVGElement>(null);
  const client = useQueryClient();
  const queryKey = [...queryKeys.banking, 'cheque-preview', cheque?.id];
  const path = '/api/banking/pdcs/' + cheque?.id + '/print';
  const preview = useQuery({
    queryKey, enabled: Boolean(cheque), gcTime: 0, retry: false, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const current = await requestJson<Preview>(path + '?history=1', { signal, cache: 'no-store' });

      if (!cheque || !current.cheque || (Object.keys(current.cheque) as (keyof ChequeDetails)[]).some(key => current.cheque[key] !== cheque[key])) {
        throw new Error(t('printing.changed'));
      }

      return current;
    },
  });
  const print = useMutation({
    mutationFn: async ({ version, requestCount }: Preview) => {
      if (!frame.current || !leaf.current || !prepareCheque(frame.current, leaf.current, format)) {
        throw new Error(t('printing.overflow'));
      }

      const result = await requestJson<Preview>(path, {
        method: 'POST',
        body: JSON.stringify({ version, expectedCount: requestCount, confirmReprint: requestCount > 0, reason: reason.trim() || undefined }),
      });

      if (result.requestCount !== requestCount + 1 || result.version !== version) {
        throw new Error(t('printing.changed'));
      }

      return result;
    },
    onSuccess: result => {
      client.setQueryData(queryKey, result);
      onSettled();
      frame.current?.contentWindow?.print();
    },
    onError: err => {
      frame.current?.contentDocument?.body.replaceChildren();
      onSettled();
      toast.error(apiErrorMessage(err));
      void client.invalidateQueries({ queryKey });
    },
  });

  return { preview, print, frame, leaf };
}
