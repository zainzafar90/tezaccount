import { useState } from 'react';

export type PosEntryMode = 'rapid' | 'catalog';

export const POS_ENTRY_MODE_KEY = 'tezaccount_pos_entry_mode';

type ModeStorage = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): ModeStorage | undefined {
  return typeof window === 'undefined' ? undefined : window.localStorage;
}

function prefersTouch(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
}

function storedMode(storage: ModeStorage | undefined): string | null | undefined {
  try {
    return storage?.getItem(POS_ENTRY_MODE_KEY);
  } catch {
    return null;
  }
}

export function readPosEntryMode(storage: ModeStorage | undefined = defaultStorage(), isTouch = prefersTouch()): PosEntryMode {
  const stored = storedMode(storage);

  if (stored === 'rapid' || stored === 'catalog') {
    return stored;
  }

  return isTouch ? 'catalog' : 'rapid';
}

export function writePosEntryMode(mode: PosEntryMode, storage: ModeStorage | undefined = defaultStorage()): void {
  try {
    storage?.setItem(POS_ENTRY_MODE_KEY, mode);
  } catch {
    /* Private mode blocks storage; keep in-memory mode */
  }
}

export function usePosEntryMode(): [PosEntryMode, (next: PosEntryMode) => void] {
  const [mode, setMode] = useState<PosEntryMode>(() => readPosEntryMode());

  function changeMode(next: PosEntryMode) {
    setMode(next);
    writePosEntryMode(next);
  }

  return [mode, changeMode];
}
