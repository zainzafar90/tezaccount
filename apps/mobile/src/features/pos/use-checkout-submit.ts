import type { MinorUnits } from '@tezaccount/shared';
import * as Haptics from 'expo-haptics';
import { useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
import { ApiError, userMessage } from '../../core/api-error';
import { useToast } from '../../design/toast';
import { creditSaleToastMessage } from './cash-feedback';
import { usePos } from './pos-provider';
import type { QueuedSale } from './pos-queue';

interface SubmitParams {
  isCredit: boolean;
  canComplete: boolean;
  tendered: MinorUnits | null;
  paidNow: MinorUnits | null;
  overrideCreditLimit: boolean;
  creditSignature: string;
}

export function useCheckoutSubmit() {
  const navigation = useNavigation();
  const toast = useToast();
  const pos = usePos();
  const mountedRef = useRef(true);
  const submittingRef = useRef(pos.creditSubmitting);
  const cashSubmittedRef = useRef(false);
  const [completedSale, setCompletedSale] = useState<QueuedSale | null>(null);
  const [serverLimitBlockedFor, setServerLimitBlockedFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  submittingRef.current = pos.creditSubmitting;

  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !pos.creditSubmitting });
  }, [navigation, pos.creditSubmitting]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => submittingRef.current);

    return () => {
      subscription.remove();
    };
  }, []);

  const clearFeedback = useCallback(() => {
    setError(null);
    setServerLimitBlockedFor(null);
  }, []);

  const submit = useCallback(async ({ isCredit, canComplete, tendered, paidNow, overrideCreditLimit, creditSignature }: SubmitParams) => {
    if (!canComplete || pos.creditSubmitting || pos.pendingCredit) {
      return;
    }

    setError(null);

    if (!isCredit) {
      if (cashSubmittedRef.current) {
        return;
      }

      cashSubmittedRef.current = true;

      try {
        if (tendered === null) {
          throw new Error('Enter a valid cash amount');
        }

        const saved = pos.completeSale(tendered);

        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setCompletedSale(saved);
      } catch (failure) {
        cashSubmittedRef.current = false;
        setError(userMessage(failure));
      }

      return;
    }

    try {
      if (paidNow === null) {
        throw new Error('Enter a valid cash amount');
      }

      const saved = await pos.completeCreditSale({ paidNowMinor: paidNow, overrideCreditLimit });

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      if (mountedRef.current) {
        setCompletedSale(saved);
      } else {
        toast(creditSaleToastMessage(saved.status === 'synced' ? saved.invoiceNumber : undefined), 'success');
      }
    } catch (failure) {
      const message = userMessage(failure);

      if (!mountedRef.current) {
        toast(message, 'error');

        return;
      }

      if (failure instanceof ApiError && (failure.apiCode === 'CREDIT_LIMIT_EXCEEDED' || failure.apiCode === 'CREDIT_LIMIT_NOT_SET')) {
        setServerLimitBlockedFor(creditSignature);
      }

      setError(message);
    }
  }, [pos, toast]);

  return {
    submitting: pos.creditSubmitting,
    completedSale,
    markCompleted: setCompletedSale,
    serverLimitBlockedFor,
    error,
    clearFeedback,
    submit,
  };
}
