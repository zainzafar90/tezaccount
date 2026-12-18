import type { MinorUnits } from '@tezaccount/shared';
import * as Haptics from 'expo-haptics';
import { useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
import { ApiError, userMessage } from '../../core/api-error';
import { useToast } from '../../design/toast';
import { usePos } from './pos-provider';

interface SubmitParams {
  isCredit: boolean;
  canComplete: boolean;
  tendered: MinorUnits | null;
  paidNow: MinorUnits | null;
  overrideCreditLimit: boolean;
  creditSignature: string;
}

export function useCheckoutSubmit() {
  const router = useRouter();
  const navigation = useNavigation();
  const toast = useToast();
  const pos = usePos();
  const mountedRef = useRef(true);
  const submittingRef = useRef(pos.creditSubmitting);
  const cashSubmittedRef = useRef(false);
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

        pos.completeSale(tendered);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        toast(pos.sync.online ? 'Sale saved' : 'Saved offline. It will sync when you are back online.');
        router.back();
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
      toast(saved.status === 'synced' ? `Credit sale ${saved.invoiceNumber} posted` : 'Credit sale posted');

      if (mountedRef.current) {
        router.back();
      }
    } catch (failure) {
      const message = userMessage(failure);

      if (!mountedRef.current) {
        toast(message);

        return;
      }

      if (failure instanceof ApiError && (failure.apiCode === 'CREDIT_LIMIT_EXCEEDED' || failure.apiCode === 'CREDIT_LIMIT_NOT_SET')) {
        setServerLimitBlockedFor(creditSignature);
      }

      setError(message);
    }
  }, [pos, router, toast]);

  return { submitting: pos.creditSubmitting, serverLimitBlockedFor, error, clearFeedback, submit };
}
