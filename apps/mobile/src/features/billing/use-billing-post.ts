import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigation, useRouter } from 'expo-router';
import { ApiError, logFailure, userMessage } from '../../core/api-error';
import { queryKeys } from '../../core/query-keys';
import { useRequestKey } from '../../core/use-request-key';
import { useToast } from '../../design/toast';
import { useWorkspace } from '../auth/workspace-context';

export function useBillingPost<T>(action: 'invoice' | 'payment', post: (body: T, key: string) => Promise<string>) {
  const router = useRouter();
  const navigation = useNavigation();
  const client = useQueryClient();
  const toast = useToast();
  const requestKey = useRequestKey();
  const { scope, organization } = useWorkspace();

  return useMutation({
    mutationFn: (build: () => T) => {
      const body = build();

      return post(body, requestKey(body));
    },
    onSuccess: (message) => {
      void client.invalidateQueries({ queryKey: queryKeys.sales(scope) });

      if (action === 'invoice') {
        void client.invalidateQueries({ queryKey: queryKeys.catalog(organization.id), refetchType: 'all' });
      }

      toast(message, 'success');

      if (navigation.isFocused() && router.canGoBack()) {
        router.back();
      } else if (navigation.isFocused()) {
        router.replace('/');
      }
    },
    onError: (error) => {
      logFailure(action, error);
      toast(userMessage(error), 'error');

      if (error instanceof ApiError && error.apiCode === 'INVOICE_TOTAL_CHANGED') {
        void client.invalidateQueries({ queryKey: queryKeys.salesRegister(scope, 'invoice-preview') });
      }
    },
  });
}
