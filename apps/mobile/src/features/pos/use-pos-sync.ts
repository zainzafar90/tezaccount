import { useNetworkState } from 'expo-network';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { submitCheckout } from './pos-checkout.api';
import type { QueueEvent, QueuedSale } from './pos-queue';
import { flushQueue, type FlushResult } from './pos-sync';

const SYNC_INTERVAL_MS = 30_000;

interface SyncDeps {
  getSales: () => QueuedSale[];
  dispatch: (event: QueueEvent) => void;
  onSignedOut: () => void;
  onQueueSettled?: (result: FlushResult) => void;
  autoSync?: boolean;
}

export interface SyncStatus {
  online: boolean;
  running: boolean;
  lastError: string | null;
}

export function usePosSync({ getSales, dispatch, onSignedOut, onQueueSettled, autoSync = true }: SyncDeps) {
  const network = useNetworkState();
  const online = network.isConnected !== false && network.isInternetReachable !== false;
  const runningRef = useRef(false);
  const [state, setState] = useState<{ running: boolean; lastError: string | null }>({ running: false, lastError: null });

  const syncNow = useCallback(async () => {
    if (runningRef.current) {
      return;
    }

    runningRef.current = true;
    setState((current) => ({ ...current, running: true }));

    try {
      const result = await flushQueue({ getSales, dispatch, submit: submitCheckout, now: Date.now });
      const signedOut = result.stoppedBy === 'signed_out';

      setState({ running: false, lastError: signedOut ? 'Sign in again to sync sales' : null });

      if (result.synced > 0 || result.rejected > 0) {
        onQueueSettled?.(result);
      }

      if (signedOut) {
        onSignedOut();
      }
    } catch (error) {
      setState({ running: false, lastError: error instanceof Error ? error.message : 'Sync failed' });
    } finally {
      runningRef.current = false;
    }
  }, [getSales, dispatch, onSignedOut, onQueueSettled]);

  useEffect(() => {
    if (online && autoSync) {
      void syncNow();
    }
  }, [online, autoSync, syncNow]);

  useEffect(() => {
    if (!autoSync) {
      return;
    }

    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        void syncNow();
      }
    });
    const timer = setInterval(() => void syncNow(), SYNC_INTERVAL_MS);

    return () => {
      subscription.remove();
      clearInterval(timer);
    };
  }, [autoSync, syncNow]);

  const status = useMemo<SyncStatus>(() => ({ online, ...state }), [online, state]);

  return { status, syncNow };
}
