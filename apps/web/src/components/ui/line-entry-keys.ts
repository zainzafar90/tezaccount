import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';

export interface LineKeyModifiers {
  key: string;
  shiftKey: boolean;
  altKey: boolean;
  ctrlOrMeta: boolean;
  isComposing: boolean;
}

export interface LineTabInput extends LineKeyModifiers {
  isLastRow: boolean;
  isLastCell: boolean;
  rowIsComplete: boolean;
}

export interface LinePickInput extends LineKeyModifiers {
  isExpanded: boolean;
  hasActiveOption: boolean;
}

export interface LineRowProps {
  'data-line-row': '';
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  onKeyDownCapture: (event: KeyboardEvent<HTMLElement>) => void;
}

export interface LineEntryKeys {
  rowProps: (index: number, rowIsComplete: boolean) => LineRowProps;
  onPicked: () => void;
}

const FIELD_SELECTOR = 'input:not([type=hidden]), select, textarea, button[aria-haspopup]';
const ROW_SELECTOR = '[data-line-row]';
const ACTIONS_SELECTOR = '[data-line-actions]';
const IME_KEY_CODE = 229;

function isPlainKey(input: LineKeyModifiers, key: string): boolean {
  return input.key === key && !input.shiftKey && !input.altKey && !input.ctrlOrMeta && !input.isComposing;
}

export function shouldAppendLineOnTab(input: LineTabInput): boolean {
  return isPlainKey(input, 'Tab') && input.isLastRow && input.isLastCell && input.rowIsComplete;
}

export function shouldAdvanceAfterPick(input: LinePickInput): boolean {
  return isPlainKey(input, 'Enter') && input.isExpanded && input.hasActiveOption;
}

export function isImeComposing(event: { keyCode: number; nativeEvent: { isComposing: boolean } }): boolean {
  return event.nativeEvent.isComposing || event.keyCode === IME_KEY_CODE;
}

function readModifiers(event: KeyboardEvent<HTMLElement>): LineKeyModifiers {
  return {
    key: event.key,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    ctrlOrMeta: event.ctrlKey || event.metaKey,
    isComposing: isImeComposing(event),
  };
}

function lineFields(row: Element): HTMLElement[] {
  return Array.from(row.querySelectorAll<HTMLElement>(FIELD_SELECTOR)).filter(
    (el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.closest(ACTIONS_SELECTOR) === null
  );
}

function focusLineStart(row: Element | undefined): void {
  const fields = row ? lineFields(row) : [];
  const search = fields.find((el) => el.getAttribute('role') === 'combobox');

  (search ?? fields[0])?.focus();
}

function focusNextField(from: HTMLElement): void {
  const row = from.closest(ROW_SELECTOR);
  const fields = row ? lineFields(row) : [];
  const at = fields.indexOf(from);

  if (at >= 0) {
    fields[at + 1]?.focus();
  }
}

export function useLineEntryKeys(lineCount: number, onAppend: () => void): LineEntryKeys {
  const pickRef = useRef<HTMLElement | null>(null);
  const [advanceFrom, setAdvanceFrom] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (!advanceFrom) {
      return;
    }

    setAdvanceFrom(null);
    focusNextField(advanceFrom);
  }, [advanceFrom]);

  function handleKeyDownCapture(event: KeyboardEvent<HTMLElement>) {
    const target = event.target;
    const isPick = target instanceof HTMLElement && target.getAttribute('role') === 'combobox' && shouldAdvanceAfterPick({
      ...readModifiers(event),
      isExpanded: target.getAttribute('aria-expanded') === 'true',
      hasActiveOption: Boolean(target.getAttribute('aria-activedescendant')),
    });

    /* Headless commits after capture; onPicked consumes this */
    pickRef.current = isPick ? target : null;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>, index: number, rowIsComplete: boolean) {
    const row = event.currentTarget;
    const fields = lineFields(row);
    const append = shouldAppendLineOnTab({
      ...readModifiers(event),
      isLastRow: index === lineCount - 1,
      isLastCell: fields.length > 0 && fields[fields.length - 1] === event.target,
      rowIsComplete,
    });

    if (!append) {
      return;
    }

    event.preventDefault();
    /* Mount the new line before focusing it */
    flushSync(onAppend);
    focusLineStart(row.parentElement?.querySelectorAll(`:scope > ${ROW_SELECTOR}`)[index + 1]);
  }

  function onPicked() {
    const from = pickRef.current;

    pickRef.current = null;

    if (from) {
      setAdvanceFrom(from);
    }
  }

  return {
    rowProps: (index, rowIsComplete) => ({
      'data-line-row': '',
      onKeyDownCapture: handleKeyDownCapture,
      onKeyDown: (event) => handleKeyDown(event, index, rowIsComplete),
    }),
    onPicked,
  };
}
