import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { ApiError } from '../../core/api-error';
import { queryKeys } from '../../core/query-keys';
import { submitCheckout } from './pos-checkout.api';
import {
  markPendingAmbiguous,
  pendingToSyncedSale,
  type PendingCreditSubmission,
} from './pos-credit-idempotency';
import { clearPendingCredit, readPendingCredit, savePendingCredit } from './pos-credit-key-store';
import type { QueueEvent, QueuedSale } from './pos-queue';
import { classifyCheckoutFailure } from './pos-sync';

interface CreditRunnerDeps {
  organizationId: string;
  scope: string;
  online: boolean;
  getSales: () => QueuedSale[];
  dispatch: (event: QueueEvent) => void;
  resetDraft: () => void;
  retryPricing: () => void;
}

export function usePosCreditRunner(deps: CreditRunnerDeps) {
  const { organizationId, scope, online, getSales, dispatch, resetDraft, retryPricing } = deps;
  const client = useQueryClient();
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [pending, setPendingState] = useState<PendingCreditSubmission | null>(() => readPendingCredit(organizationId));
  const pendingRef = useRef<PendingCreditSubmission | null>(pending);

  const setPending = useCallback((next: PendingCreditSubmission | null) => {
    if (next) {
      savePendingCredit(organizationId, next);
    } else {
      clearPendingCredit(organizationId);
    }

    pendingRef.current = next;
    setPendingState(next);
  }, [organizationId]);

  const execute = useCallback(async (submission: PendingCreditSubmission): Promise<QueuedSale> => {
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const receipt = await submitCheckout(submission.payload);

      if (!getSales().some((sale) => sale.id === submission.id)) {
        dispatch({
          type: 'record_synced',
          invoiceNumber: receipt.invoiceNumber,
          invoiceId: receipt.invoiceId,
          sale: pendingToSyncedSale(submission),
        });
      }

      setPending(null);
      resetDraft();
      void client.invalidateQueries({ queryKey: queryKeys.sales(scope) });
      void client.invalidateQueries({ queryKey: queryKeys.catalog(organizationId), refetchType: 'all' });

      const saved = getSales().find((sale) => sale.id === submission.id);

      if (!saved) {
        throw new Error('Sale was posted but could not be recorded on this phone');
      }

      return saved;
    } catch (error) {
      if (classifyCheckoutFailure(error, submission.ambiguous) === 'reject') {
        setPending(null);
      } else {
        setPending(markPendingAmbiguous(submission));
      }

      if (error instanceof ApiError && error.apiCode === 'POS_QUOTE_CHANGED') {
        retryPricing();
      }

      if (error instanceof ApiError && error.apiCode === 'INSUFFICIENT_STOCK') {
        void client.invalidateQueries({ queryKey: queryKeys.catalog(organizationId), refetchType: 'all' });
      }

      throw error;
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [client, dispatch, getSales, organizationId, resetDraft, retryPricing, scope, setPending]);

  const startSubmission = useCallback(async (submission: PendingCreditSubmission): Promise<QueuedSale> => {
    if (submittingRef.current) {
      throw new Error('A credit sale is already being submitted');
    }

    if (pendingRef.current) {
      throw new Error('Retry or discard the pending credit sale first');
    }

    setPending(submission);

    return execute(submission);
  }, [execute, setPending]);

  const retryPending = useCallback(async (): Promise<QueuedSale> => {
    if (submittingRef.current) {
      throw new Error('A credit sale is already being submitted');
    }

    const current = pendingRef.current;

    if (!current) {
      throw new Error('No pending credit sale to retry');
    }

    if (!online) {
      throw new Error('Connect to the internet to retry the pending credit sale');
    }

    return execute(current);
  }, [execute, online]);

  const discardPending = useCallback(() => {
    if (!submittingRef.current) {
      setPending(null);
    }
  }, [setPending]);

  return {
    submitting,
    submittingRef,
    pending,
    pendingRef,
    startSubmission,
    retryPending,
    discardPending,
  };
}
