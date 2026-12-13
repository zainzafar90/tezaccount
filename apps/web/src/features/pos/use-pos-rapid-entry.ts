import { useState, type KeyboardEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import type { SearchProductHit } from '../masters/masters-search.api';
import type { PosCartLine } from './pos-cart-panel';
import { isImeComposing, type PosCatalogKeyboardHandle } from './pos-keyboard-utils';
import {
  findRapidEntryIssue,
  isValidRapidCell,
  parseRapidQty,
  parseRapidRate,
  rateOverrideFor,
  type RapidCell,
  type RapidEntryIssue,
} from './pos-rapid-entry-rules';
import { rapidKeyboardHandle } from './pos-rapid-keyboard-handle';
import { usePosRapidCellRefs } from './use-pos-rapid-cell-refs';
import { usePosRapidDrafts } from './use-pos-rapid-drafts';
import { usePosRapidSearch } from './use-pos-rapid-search';

export interface UsePosRapidEntryParams {
  lines: PosCartLine[];
  canOverridePrice: boolean;
  saleEpoch: number;
  isOffline: boolean;
  searchInputRef: RefObject<HTMLInputElement | null>;
  catalogNavRef?: RefObject<PosCatalogKeyboardHandle | null>;
  onAdd: (prod: SearchProductHit, qty: number, saleEpoch: number) => void;
  onSetQty: (productId: string, qty: number) => void;
  onSetRate: (productId: string, rateOverrideMinor: string | undefined) => void;
  onRemove: (productId: string) => void;
  onAdjustLastQty: (delta: number) => void;
}

function hasModifier(event: KeyboardEvent<HTMLInputElement>): boolean {
  return event.altKey || event.ctrlKey || event.metaKey;
}

export function usePosRapidEntry(params: UsePosRapidEntryParams) {
  const { lines, canOverridePrice, saleEpoch, isOffline, searchInputRef, catalogNavRef } = params;
  const { focusCell, registerCell } = usePosRapidCellRefs();
  const [blocked, setBlocked] = useState<RapidEntryIssue | null>(null);
  const { drafts, setDraft, dropLine } = usePosRapidDrafts(saleEpoch);
  const search = usePosRapidSearch({ saleEpoch, isOffline, onCommit: commitProduct });
  const issue = findRapidEntryIssue(search.text, lines, drafts);
  const shownIssue = blocked && issue ? issue : null;

  function openNextSearch() {
    searchInputRef.current?.focus();
    search.setOpen(true);
  }

  /* Row must exist before its Qty takes focus */
  function commitProduct(prod: SearchProductHit, qty: number, epoch: number) {
    setBlocked(null);
    flushSync(() => params.onAdd(prod, qty, epoch));
    focusCell(prod.id, 'qty');
  }

  function changeCell(line: PosCartLine, cell: RapidCell, text: string) {
    setBlocked(null);
    setDraft(line.productId, cell, text);

    if (cell === 'qty') {
      const qty = parseRapidQty(text);

      if (qty !== null) {
        params.onSetQty(line.productId, qty);
      }

      return;
    }

    const rate = parseRapidRate(text);

    if (rate !== null) {
      params.onSetRate(line.productId, rateOverrideFor(line, rate));
    }
  }

  function finishCell(line: PosCartLine, cell: RapidCell): boolean {
    const text = drafts[line.productId]?.[cell];

    if (text !== undefined && !isValidRapidCell(cell, text)) {
      setBlocked({ kind: cell, productId: line.productId });

      return false;
    }

    setDraft(line.productId, cell, undefined);

    return true;
  }

  function handleCellKeyDown(line: PosCartLine, cell: RapidCell, event: KeyboardEvent<HTMLInputElement>) {
    if (isImeComposing(event) || hasModifier(event)) {
      return;
    }

    if (event.key === 'Escape') {
      setDraft(line.productId, cell, undefined);

      return;
    }

    if ((event.key !== 'Tab' && event.key !== 'Enter') || event.shiftKey) {
      return;
    }

    event.preventDefault();

    if (!finishCell(line, cell)) {
      event.currentTarget.select();

      return;
    }

    if (event.key === 'Tab' && cell === 'qty' && canOverridePrice) {
      focusCell(line.productId, 'rate');

      return;
    }

    openNextSearch();
  }

  function handleCellBlur(line: PosCartLine, cell: RapidCell) {
    const text = drafts[line.productId]?.[cell];

    if (text !== undefined && isValidRapidCell(cell, text)) {
      setDraft(line.productId, cell, undefined);
    }
  }

  function removeLine(line: PosCartLine) {
    setBlocked(null);
    dropLine(line.productId);
    params.onRemove(line.productId);
    searchInputRef.current?.focus();
  }

  function changeSearch(text: string) {
    setBlocked(null);
    search.setText(text);
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (isImeComposing(event)) {
      return;
    }

    if (event.key === 'Escape' && (search.text || search.isOpen)) {
      event.preventDefault();
      changeSearch('');

      return;
    }

    if (!search.text && (event.key === '+' || event.key === '=' || event.key === '-')) {
      event.preventDefault();
      params.onAdjustLastQty(event.key === '-' ? -1 : 1);

      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      search.move(event.key === 'ArrowDown' ? 1 : -1);

      return;
    }

    if (event.key === 'Enter' && !event.shiftKey && !hasModifier(event)) {
      event.preventDefault();
      void search.submit();
    }
  }

  function holdCheckout(): boolean {
    if (!issue) {
      return false;
    }

    setBlocked(issue);

    if (issue.kind === 'search') {
      searchInputRef.current?.focus();
    } else {
      focusCell(issue.productId, issue.kind);
    }

    return true;
  }

  if (catalogNavRef) {
    catalogNavRef.current = rapidKeyboardHandle({
      hasText: () => search.text.length > 0,
      move: search.move,
      submit: () => void search.submit(),
      typeChar: (ch) => {
        searchInputRef.current?.focus({ preventScroll: true });
        changeSearch(search.text + ch);
      },
      holdCheckout,
    });
  }

  return {
    search, drafts, shownIssue, registerCell, changeCell, handleCellKeyDown, handleCellBlur, removeLine, changeSearch, handleSearchKeyDown,
  };
}

export type PosRapidEntryController = ReturnType<typeof usePosRapidEntry>;
