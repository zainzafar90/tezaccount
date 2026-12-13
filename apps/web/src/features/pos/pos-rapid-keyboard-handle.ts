import type { GridNavDirection, PosCatalogKeyboardHandle } from './pos-keyboard-utils';

const VERTICAL_STEP: Partial<Record<GridNavDirection, 1 | -1>> = { down: 1, up: -1 };

export interface RapidKeyboardTarget {
  hasText: () => boolean;
  move: (step: 1 | -1) => void;
  submit: () => void;
  typeChar: (ch: string) => void;
  holdCheckout: () => boolean;
}

export function rapidKeyboardHandle(target: RapidKeyboardTarget): PosCatalogKeyboardHandle {
  return {
    move: (dir) => {
      const step = VERTICAL_STEP[dir];

      if (step) {
        target.move(step);
      }
    },
    addHighlighted: target.submit,
    typeChar: target.typeChar,
    hasSearchText: target.hasText,
    holdCheckout: target.holdCheckout,
  };
}
