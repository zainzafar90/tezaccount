import { useCallback, useEffect, useRef, useState } from 'react';
import type { SearchProductHit } from '../masters/masters-search.api';
import { resolvePosSearchHit, type PosSearchHit, type ResolvePosSearchOptions } from './pos-product-search';

export interface PendingSearchHandle {
  begin: () => { token: number; cancelEpoch: number };
  end: (token: number) => void;
  isCurrent: (cancelEpoch: number, token?: number) => boolean;
  cancelToken: (token: number) => void;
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

    if (pending && !params.pendingSearch?.isCurrent(pending.cancelEpoch, pending.token)) {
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

export function usePosPendingSearch(saleEpoch: number, scopeKey?: string | null) {
  const [hasPendingSearch, setHasPendingSearch] = useState(false);
  const tokensRef = useRef<Set<number>>(new Set());
  const cancelledTokensRef = useRef<Set<number>>(new Set());
  const nextTokenRef = useRef(0);
  const cancelEpochRef = useRef(0);
  const scopeRef = useRef({ saleEpoch, scopeKey });

  if (scopeRef.current.saleEpoch !== saleEpoch || scopeRef.current.scopeKey !== scopeKey) {
    scopeRef.current = { saleEpoch, scopeKey };
    cancelEpochRef.current += 1;
    tokensRef.current.clear();
    cancelledTokensRef.current.clear();
  }

  const cancelAll = useCallback(() => {
    cancelEpochRef.current += 1;
    tokensRef.current.clear();
    cancelledTokensRef.current.clear();
    setHasPendingSearch(false);
  }, []);
  const cancelToken = useCallback((token: number) => {
    if (tokensRef.current.has(token)) {
      cancelledTokensRef.current.add(token);
      tokensRef.current.delete(token);
      setHasPendingSearch(tokensRef.current.size > 0);
    }
  }, []);

  useEffect(() => {
    cancelAll();
  }, [saleEpoch, scopeKey, cancelAll]);

  const begin = useCallback(() => {
    const token = ++nextTokenRef.current;

    tokensRef.current.add(token);
    setHasPendingSearch(true);

    return { token, cancelEpoch: cancelEpochRef.current };
  }, []);
  const end = useCallback((token: number) => {
    tokensRef.current.delete(token);
    cancelledTokensRef.current.delete(token);
    setHasPendingSearch(tokensRef.current.size > 0);
  }, []);
  const isCurrent = useCallback(
    (epoch: number, token?: number) => epoch === cancelEpochRef.current && (token === undefined || !cancelledTokensRef.current.has(token)),
    []
  );
  const hasActive = useCallback(() => tokensRef.current.size > 0, []);

  return {
    hasPendingSearch,
    handle: { begin, end, isCurrent, cancelToken, cancelAll, hasActive } satisfies PendingSearchHandle,
  };
}

export function useEpochSearchDraft(saleEpoch: number) {
  const [typed, setTyped] = useState({ epoch: saleEpoch, text: '' });
  const epochRef = useRef(saleEpoch);
  const searchRef = useRef('');
  const userMovedSelectionRef = useRef(false);
  const inputGenRef = useRef(0);

  if (epochRef.current !== saleEpoch) {
    epochRef.current = saleEpoch;
    searchRef.current = '';
    userMovedSelectionRef.current = false;
    inputGenRef.current += 1;
  }

  const search = typed.epoch === saleEpoch ? typed.text : '';

  function setSearchValue(next: string, bumpGen = false) {
    if (bumpGen) {
      inputGenRef.current += 1;
    }

    userMovedSelectionRef.current = false;
    epochRef.current = saleEpoch;
    searchRef.current = next;
    setTyped({ epoch: saleEpoch, text: next });
  }

  return { search, searchRef, userMovedSelectionRef, inputGenRef, setSearchValue };
}
