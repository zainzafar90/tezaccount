import { useCallback, useEffect, useRef, useState } from 'react';
import type { SearchProductHit } from '../masters/masters-search.api';
import { resolvePosSearchHit, type PosSearchHit, type ResolvePosSearchOptions } from './pos-product-search';

export interface PendingSearchHandle {
  begin: () => { token: number; cancelEpoch: number };
  end: (token: number) => void;
  isCurrent: (cancelEpoch: number) => boolean;
  cancelAll: () => void;
  hasActive: () => boolean;
}

export async function runPendingPosScan(params: {
  items: SearchProductHit[];
  term: string;
  debouncedTerm: string;
  categoryIds: string[];
  pickIndex: number;
  isStale: boolean;
  options: ResolvePosSearchOptions;
  pendingSearch?: PendingSearchHandle;
  onUnavailable?: () => void;
}): Promise<PosSearchHit | null> {
  const pending = params.pendingSearch?.begin();

  try {
    const hit = await resolvePosSearchHit(
      params.items, params.term, params.debouncedTerm, params.categoryIds, params.pickIndex, params.isStale, params.options
    );

    if (pending && !params.pendingSearch?.isCurrent(pending.cancelEpoch)) {
      return null;
    }

    if (!hit.product) {
      if (hit.failed && params.term) {
        params.onUnavailable?.();
      }

      return null;
    }

    return hit;
  } finally {
    if (pending) {
      params.pendingSearch?.end(pending.token);
    }
  }
}

export function usePosPendingSearch(saleEpoch: number) {
  const [hasPendingSearch, setHasPendingSearch] = useState(false);
  const tokensRef = useRef<Set<number>>(new Set());
  const nextTokenRef = useRef(0);
  const cancelEpochRef = useRef(0);
  const cancelAll = useCallback(() => {
    cancelEpochRef.current += 1;
    tokensRef.current.clear();
    setHasPendingSearch(false);
  }, []);

  useEffect(() => {
    cancelAll();
  }, [saleEpoch, cancelAll]);

  const begin = useCallback(() => {
    const token = ++nextTokenRef.current;

    tokensRef.current.add(token);
    setHasPendingSearch(true);

    return { token, cancelEpoch: cancelEpochRef.current };
  }, []);
  const end = useCallback((token: number) => {
    tokensRef.current.delete(token);
    setHasPendingSearch(tokensRef.current.size > 0);
  }, []);
  const isCurrent = useCallback((epoch: number) => epoch === cancelEpochRef.current, []);
  const hasActive = useCallback(() => tokensRef.current.size > 0, []);

  return {
    hasPendingSearch,
    handle: { begin, end, isCurrent, cancelAll, hasActive } satisfies PendingSearchHandle,
  };
}
