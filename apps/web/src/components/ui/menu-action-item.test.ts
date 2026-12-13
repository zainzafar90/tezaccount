import { describe, expect, it, vi } from 'vitest';
import { clickActiveMenuItem, runMenuAction } from './menu-action-item';

function keyEvent(key: string, item: { tagName: string; click: () => void } | null) {
  return {
    key,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    currentTarget: {
      getAttribute: () => (item ? 'item-1' : null),
      ownerDocument: { getElementById: () => item },
    },
  };
}

describe('runMenuAction', () => {
  it('closes the menu and focuses the trigger before the action runs', () => {
    const calls: string[] = [];
    const event = { preventDefault: vi.fn(() => calls.push('prevent')) };

    runMenuAction(event, () => calls.push('close'), { focus: () => calls.push('focus') }, () => calls.push('action'));

    expect(calls).toEqual(['prevent', 'close', 'focus', 'action']);
  });
});

describe('clickActiveMenuItem', () => {
  it('clicks the active button for Enter and Space and stops the menu handler', () => {
    for (const key of ['Enter', ' ']) {
      const click = vi.fn();
      const event = keyEvent(key, { tagName: 'BUTTON', click });

      clickActiveMenuItem(event);

      expect(click).toHaveBeenCalledOnce();
      expect(event.stopPropagation).toHaveBeenCalledOnce();
    }
  });

  it('leaves links, other keys and empty menus to Headless UI', () => {
    const click = vi.fn();
    const cases = [keyEvent('Enter', { tagName: 'A', click }), keyEvent('ArrowDown', { tagName: 'BUTTON', click }), keyEvent('Enter', null)];

    for (const event of cases) {
      clickActiveMenuItem(event);

      expect(event.stopPropagation).not.toHaveBeenCalled();
    }

    expect(click).not.toHaveBeenCalled();
  });
});
