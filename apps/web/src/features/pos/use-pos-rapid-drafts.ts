import { useState } from 'react';
import type { RapidCell, RapidLineDrafts } from './pos-rapid-entry-rules';

interface DraftState {
  epoch: number;
  drafts: RapidLineDrafts;
}

const NO_DRAFTS: RapidLineDrafts = {};

export function withRapidDraft(drafts: RapidLineDrafts, productId: string, cell: RapidCell, text: string | undefined): RapidLineDrafts {
  const { [cell]: _previous, ...rest } = drafts[productId] ?? {};

  return { ...drafts, [productId]: text === undefined ? rest : { ...rest, [cell]: text } };
}

/* Typed qty/rate text per line, dropped with each new sale */
export function usePosRapidDrafts(saleEpoch: number) {
  const [state, setState] = useState<DraftState>({ epoch: saleEpoch, drafts: NO_DRAFTS });
  const drafts = state.epoch === saleEpoch ? state.drafts : NO_DRAFTS;

  function setDraft(productId: string, cell: RapidCell, text: string | undefined) {
    setState((prev) => {
      const base = prev.epoch === saleEpoch ? prev.drafts : NO_DRAFTS;

      return { epoch: saleEpoch, drafts: withRapidDraft(base, productId, cell, text) };
    });
  }

  function dropLine(productId: string) {
    setState((prev) => {
      const { [productId]: _dropped, ...rest } = prev.epoch === saleEpoch ? prev.drafts : NO_DRAFTS;

      return { epoch: saleEpoch, drafts: rest };
    });
  }

  return { drafts, setDraft, dropLine };
}
