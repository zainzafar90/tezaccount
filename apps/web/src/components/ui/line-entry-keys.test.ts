import { describe, expect, it } from 'vitest';
import { isImeComposing, shouldAdvanceAfterPick, shouldAppendLineOnTab, type LinePickInput, type LineTabInput } from './line-entry-keys';

const tabOnLastCell: LineTabInput = {
  key: 'Tab',
  shiftKey: false,
  altKey: false,
  ctrlOrMeta: false,
  isComposing: false,
  isLastRow: true,
  isLastCell: true,
  rowIsComplete: true,
};

const enterOnActiveOption: LinePickInput = {
  key: 'Enter',
  shiftKey: false,
  altKey: false,
  ctrlOrMeta: false,
  isComposing: false,
  isExpanded: true,
  hasActiveOption: true,
};

describe('shouldAppendLineOnTab', () => {
  it('appends when Tab leaves the last cell of a complete last row', () => {
    expect(shouldAppendLineOnTab(tabOnLastCell)).toBe(true);
  });

  it.each<[string, Partial<LineTabInput>]>([
    ['a row that is not last', { isLastRow: false }],
    ['a cell that is not last', { isLastCell: false }],
    ['a blank or incomplete row', { rowIsComplete: false }],
    ['Shift+Tab', { shiftKey: true }],
    ['Alt+Tab', { altKey: true }],
    ['Ctrl or Cmd held', { ctrlOrMeta: true }],
    ['IME composition', { isComposing: true }],
    ['Enter', { key: 'Enter' }],
    ['Ctrl/Cmd+Enter submit', { key: 'Enter', ctrlOrMeta: true }],
  ])('keeps native behaviour for %s', (_label, patch) => {
    expect(shouldAppendLineOnTab({ ...tabOnLastCell, ...patch })).toBe(false);
  });
});

describe('shouldAdvanceAfterPick', () => {
  it('advances when Enter commits the active option of an open list', () => {
    expect(shouldAdvanceAfterPick(enterOnActiveOption)).toBe(true);
  });

  it.each<[string, Partial<LinePickInput>]>([
    ['a closed list', { isExpanded: false }],
    ['no active option', { hasActiveOption: false }],
    ['IME composition', { isComposing: true }],
    ['Ctrl/Cmd+Enter submit', { ctrlOrMeta: true }],
    ['Shift+Enter', { shiftKey: true }],
    ['Tab', { key: 'Tab' }],
  ])('stays put for %s', (_label, patch) => {
    expect(shouldAdvanceAfterPick({ ...enterOnActiveOption, ...patch })).toBe(false);
  });
});

describe('isImeComposing', () => {
  it('reads the composition flag and the legacy 229 key code', () => {
    expect(isImeComposing({ keyCode: 9, nativeEvent: { isComposing: true } })).toBe(true);
    expect(isImeComposing({ keyCode: 229, nativeEvent: { isComposing: false } })).toBe(true);
    expect(isImeComposing({ keyCode: 9, nativeEvent: { isComposing: false } })).toBe(false);
  });
});
