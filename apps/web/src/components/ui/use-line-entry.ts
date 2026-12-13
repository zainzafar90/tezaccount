import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';

export function useLineEntry<T extends HTMLElement>(count: number, append: () => void) {
  const ref = useRef<T>(null);
  const pending = useRef<number | null>(null);

  function focusProduct(index: number) {
    const row = ref.current?.querySelectorAll('[data-entry-row]')[index];

    row?.querySelector<HTMLInputElement>('input[role="combobox"]')?.focus();
  }

  useLayoutEffect(() => {
    if (pending.current !== null) {
      focusProduct(pending.current);
      pending.current = null;
    }
  }, [count]);

  function addRow() {
    pending.current = count;
    append();
  }

  function focusQuantity(index: number) {
    const row = ref.current?.querySelectorAll('[data-entry-row]')[index];
    const qty = row?.querySelector<HTMLInputElement>('[data-quantity]');

    qty?.focus();
    qty?.select();
  }

  function onKeyDown(event: KeyboardEvent<T>) {
    const field = event.target;

    if (event.key !== 'Tab' || event.defaultPrevented || event.nativeEvent.isComposing ||
      event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || !(field instanceof HTMLInputElement) ||
      !field.hasAttribute('data-line-end')) {
      return;
    }

    const row = field.closest<HTMLElement>('[data-entry-row]');

    if (!row || row.dataset.entryRow !== 'ready') {
      return;
    }

    const index = Array.from(event.currentTarget.querySelectorAll('[data-entry-row]')).indexOf(row);

    event.preventDefault();

    if (index + 1 < count) {
      focusProduct(index + 1);
    } else {
      addRow();
    }
  }

  return { ref, onKeyDown, focusQuantity, addRow };
}
