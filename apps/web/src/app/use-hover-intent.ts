import { useEffect, useMemo } from 'react';

export const HOVER_PREFETCH_DELAY_MS = 120;

export interface HoverIntentHandlers {
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onFocus: () => void;
  onBlur: () => void;
}

export function createHoverIntentController<T>(
  callback: (arg: T) => void,
  delayMs = HOVER_PREFETCH_DELAY_MS
) {
  let timer: ReturnType<typeof globalThis.setTimeout> | null = null;

  const cancel = () => {
    if (timer !== null) {
      globalThis.clearTimeout(timer);
      timer = null;
    }
  };

  const handlers = (arg: T): HoverIntentHandlers => {
    const schedule = () => {
      cancel();
      timer = globalThis.setTimeout(() => {
        timer = null;
        callback(arg);
      }, delayMs);
    };

    return { onMouseEnter: schedule, onMouseLeave: cancel, onFocus: schedule, onBlur: cancel };
  };

  return { handlers, cancel };
}

export function useHoverIntent<T>(
  callback: (arg: T) => void,
  delayMs = HOVER_PREFETCH_DELAY_MS
): (arg: T) => HoverIntentHandlers {
  const controller = useMemo(
    () => createHoverIntentController(callback, delayMs),
    [callback, delayMs]
  );

  useEffect(() => controller.cancel, [controller]);

  return controller.handlers;
}
