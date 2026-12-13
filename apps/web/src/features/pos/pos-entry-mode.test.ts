import { describe, expect, it, vi } from 'vitest';
import { POS_ENTRY_MODE_KEY, readPosEntryMode, writePosEntryMode } from './pos-entry-mode';
import { isImeComposing } from './pos-keyboard-utils';
import { memoryStorage } from './pos-memory-storage';
import { rapidKeyboardHandle } from './pos-rapid-keyboard-handle';

describe('POS entry mode preference', () => {
  it('defaults to Rapid Entry and remembers Catalog', () => {
    const storage = memoryStorage();

    expect(readPosEntryMode(storage, false)).toBe('rapid');
    writePosEntryMode('catalog', storage);
    expect(storage.getItem(POS_ENTRY_MODE_KEY)).toBe('catalog');
    expect(readPosEntryMode(storage, false)).toBe('catalog');
    writePosEntryMode('rapid', storage);
    expect(readPosEntryMode(storage, false)).toBe('rapid');
  });

  it('falls back to Rapid Entry for unknown values or blocked storage', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };

    expect(readPosEntryMode({ getItem: () => 'grid', setItem: () => undefined }, false)).toBe('rapid');
    expect(readPosEntryMode(blocked, false)).toBe('rapid');
    expect(() => writePosEntryMode('catalog', blocked)).not.toThrow();
  });

  it('defaults touch screens to Catalog unless a mode was chosen', () => {
    const storage = memoryStorage();

    expect(readPosEntryMode(storage, true)).toBe('catalog');
    writePosEntryMode('rapid', storage);
    expect(readPosEntryMode(storage, true)).toBe('rapid');
  });
});

describe('isImeComposing', () => {
  it('flags keys pressed inside an IME candidate window', () => {
    expect(isImeComposing({ keyCode: 13, nativeEvent: { isComposing: true } })).toBe(true);
    expect(isImeComposing({ keyCode: 229, nativeEvent: {} })).toBe(true);
    expect(isImeComposing({ keyCode: 13, nativeEvent: { isComposing: false } })).toBe(false);
  });
});

describe('rapidKeyboardHandle', () => {
  it('maps only vertical arrows onto the results list', () => {
    const move = vi.fn();
    const handle = rapidKeyboardHandle({ hasText: () => true, move, submit: vi.fn(), typeChar: vi.fn(), holdCheckout: () => false });

    handle.move('left');
    handle.move('right');
    handle.move('down');
    handle.move('up');

    expect(move.mock.calls).toEqual([[1], [-1]]);
    expect(handle.hasSearchText()).toBe(true);
    expect(handle.holdCheckout?.()).toBe(false);
  });
});
