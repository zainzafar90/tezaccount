import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useDebouncedValue } from '../../app/use-debounced-value';
import {
  fetchMastersSearch,
  useMastersSearch,
  type MastersSearchResponse,
  type SearchProductHit,
} from '../masters/masters-search.api';
import { parsePosSearchQuery } from './pos-keyboard-utils';
import { isPosSellable, searchCachedProducts } from './pos-product-search';
import {
  decideRapidEnter,
  pickFreshRapidHit,
  rapidActiveIndex,
  stepRapidHighlight,
  type RapidHighlight,
  type RapidResults,
} from './pos-rapid-search';

export interface UsePosRapidSearchParams {
  saleEpoch: number;
  isOffline: boolean;
  onCommit: (prod: SearchProductHit, qty: number, epoch: number) => void;
}

interface TypedSearch {
  epoch: number;
  text: string;
  open: boolean;
}

const RAPID_RESULT_LIMIT = 20;

export function usePosRapidSearch({ saleEpoch, isOffline, onCommit }: UsePosRapidSearchParams) {
  const qc = useQueryClient();
  const [typed, setTyped] = useState<TypedSearch>({ epoch: saleEpoch, text: '', open: false });
  const [highlight, setHighlight] = useState<RapidHighlight | null>(null);
  const textRef = useRef('');
  const current = typed.epoch === saleEpoch ? typed : { epoch: saleEpoch, text: '', open: false };
  const parsed = parsePosSearchQuery(current.text);
  const debouncedTerm = useDebouncedValue(parsed.term, 150);
  const query = useMastersSearch<SearchProductHit>('products', debouncedTerm, debouncedTerm.length > 0 && !isOffline, RAPID_RESULT_LIMIT);
  const results = isOffline ? cachedResults() : liveResults();
  const isFresh = results !== null && results.term === parsed.term;
  const activeIndex = isFresh ? rapidActiveIndex(results, parsed.term, highlight) : -1;

  function liveResults(): RapidResults | null {
    const data = query.data;

    return data ? { term: data.query, items: data.items.filter(isPosSellable) } : null;
  }

  /* Offline: search pages already loaded this session */
  function cachedResults(): RapidResults {
    const pages = qc.getQueriesData<MastersSearchResponse<SearchProductHit>>({ queryKey: ['masters-search', 'products'] });

    return { term: parsed.term, items: searchCachedProducts(pages.map(([, page]) => page?.items ?? []), parsed.term, RAPID_RESULT_LIMIT) };
  }

  function setText(text: string, open = text.length > 0) {
    textRef.current = text;
    setHighlight(null);
    setTyped({ epoch: saleEpoch, text, open });
  }

  function setOpen(open: boolean) {
    setTyped({ ...current, open });
  }

  function commit(prod: SearchProductHit, qty: number, epoch: number) {
    setText('', false);
    onCommit(prod, qty, epoch);
  }

  async function submit() {
    const epoch = saleEpoch;
    const raw = current.text;
    const { qty, term } = parsed;
    const decision = decideRapidEnter(term, results, highlight);

    if (decision.kind === 'commit') {
      commit(decision.product, qty, epoch);

      return;
    }

    if (decision.kind === 'none') {
      return;
    }

    const fresh = await fetchMastersSearch<SearchProductHit>('products', term, RAPID_RESULT_LIMIT).catch(() => null);
    const hit = fresh ? pickFreshRapidHit(fresh.items.filter(isPosSellable), term) : undefined;

    if (hit && textRef.current === raw) {
      commit(hit, qty, epoch);
    }
  }

  function move(delta: 1 | -1) {
    if (!current.open && current.text) {
      setOpen(true);

      return;
    }

    if (results && isFresh) {
      setHighlight(stepRapidHighlight(results, parsed.term, highlight, delta));
    }
  }

  function hover(index: number) {
    if (results && isFresh) {
      setHighlight({ term: results.term, index });
    }
  }

  return {
    text: current.text,
    qty: parsed.qty,
    term: parsed.term,
    isOpen: current.open,
    isSearching: parsed.term.length > 0 && !isFresh,
    items: parsed.term.length > 0 ? (results?.items ?? []) : [],
    activeIndex,
    setText,
    setOpen,
    submit,
    move,
    hover,
    pick: (prod: SearchProductHit) => commit(prod, parsed.qty, saleEpoch),
  };
}

export type PosRapidSearch = ReturnType<typeof usePosRapidSearch>;
