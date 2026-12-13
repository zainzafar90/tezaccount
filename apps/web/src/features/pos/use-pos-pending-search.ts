import { useCallback, useEffect, useRef, useState } from 'react';

export function usePosPendingSearch() {
  const [hasPendingSearch, setHasPendingSearch] = useState(false);
  const tokensRef = useRef<Set<number>>(new Set());
  const nextTokenRef = useRef(0);
  const beginPendingSearch = useCallback(() => {
    const token = ++nextTokenRef.current;

    tokensRef.current.add(token);
    setHasPendingSearch(true);

    return token;
  }, []);
  const endPendingSearch = useCallback((token: number) => {
    tokensRef.current.delete(token);
    setHasPendingSearch(tokensRef.current.size > 0);
  }, []);

  return { hasPendingSearch, beginPendingSearch, endPendingSearch };
}

export function usePendingSearchScope(
  saleEpoch: number,
  onBegin?: () => number,
  onEnd?: (token: number) => void
) {
  const cancelEpochRef = useRef(0);
  const activeTokensRef = useRef<Set<number>>(new Set());
  const cancelAll = useCallback(() => {
    cancelEpochRef.current += 1;

    for (const token of activeTokensRef.current) {
      onEnd?.(token);
    }

    activeTokensRef.current.clear();
  }, [onEnd]);

  useEffect(() => {
    cancelAll();
  }, [saleEpoch, cancelAll]);

  useEffect(() => cancelAll, [cancelAll]);

  function begin() {
    const cancelEpoch = cancelEpochRef.current;
    const token = onBegin?.();

    if (token !== undefined) {
      activeTokensRef.current.add(token);
    }

    return {
      isCurrent: () => cancelEpoch === cancelEpochRef.current,
      end: () => {
        if (token !== undefined) {
          activeTokensRef.current.delete(token);
          onEnd?.(token);
        }
      },
    };
  }

  return {
    begin,
    cancelAll,
    hasActive: () => activeTokensRef.current.size > 0,
  };
}
