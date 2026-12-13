import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

export interface AnchorRect {
  top: number;
  bottom: number;
  left: number;
  width: number;
}

const GAP = 4;
const MAX_HEIGHT = 320;
const MIN_BELOW = 200;
const MIN_WIDTH = 320;

/* Flip above when the viewport bottom is too close */
export function placeFlyout(rect: AnchorRect, viewportHeight: number): CSSProperties {
  const below = viewportHeight - rect.bottom - GAP * 2;
  const above = rect.top - GAP * 2;
  const width = Math.max(rect.width, MIN_WIDTH);

  if (below < MIN_BELOW && above > below) {
    return { left: rect.left, width, bottom: viewportHeight - rect.top + GAP, maxHeight: Math.min(MAX_HEIGHT, above) };
  }

  return { left: rect.left, width, top: rect.bottom + GAP, maxHeight: Math.min(MAX_HEIGHT, Math.max(below, 0)) };
}

export function usePosFlyoutAnchor(anchorRef: RefObject<HTMLElement | null>, isOpen: boolean): CSSProperties | null {
  const [rect, setRect] = useState<AnchorRect | null>(null);

  useLayoutEffect(() => {
    const el = anchorRef.current;

    if (!isOpen || !el) {
      return;
    }

    function measure() {
      const box = el?.getBoundingClientRect();

      if (box) {
        setRect({ top: box.top, bottom: box.bottom, left: box.left, width: box.width });
      }
    }

    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);

    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [anchorRef, isOpen]);

  return isOpen && rect ? placeFlyout(rect, window.innerHeight) : null;
}
