import { useRef } from 'react';
import type { RapidCell } from './pos-rapid-entry-rules';

export function usePosRapidCellRefs() {
  const cellRefs = useRef(new Map<string, HTMLInputElement>());

  function focusCell(productId: string, cell: RapidCell) {
    const el = cellRefs.current.get(`${productId}:${cell}`);

    el?.focus();
    el?.select();
  }

  function registerCell(productId: string, cell: RapidCell) {
    return (el: HTMLInputElement | null) => {
      if (el) {
        cellRefs.current.set(`${productId}:${cell}`, el);
      } else {
        cellRefs.current.delete(`${productId}:${cell}`);
      }
    };
  }

  return { focusCell, registerCell };
}
