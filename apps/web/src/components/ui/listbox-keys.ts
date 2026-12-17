import type { KeyboardEvent } from 'react';

export function stepActiveIndex(index: number, count: number, delta: number): number {
  if (count === 0) {
    return 0;
  }

  return (index + delta + count) % count;
}

export function clampActiveIndex(index: number, count: number): number {
  if (count <= 0) {
    return 0;
  }

  return Math.min(Math.max(index, 0), count - 1);
}

export function nextListboxIndex(key: string, current: number, count: number, hasQuery: boolean): number | null {
  if (count <= 0) {
    return null;
  }

  const index = clampActiveIndex(current, count);

  if (key === 'ArrowDown') {
    return stepActiveIndex(index, count, 1);
  }

  if (key === 'ArrowUp') {
    return stepActiveIndex(index, count, -1);
  }

  if (!hasQuery && key === 'Home') {
    return 0;
  }

  if (!hasQuery && key === 'End') {
    return count - 1;
  }

  return null;
}

export function openTriggerOnArrow(event: KeyboardEvent<HTMLButtonElement>, isOpen: boolean): void {
  if (!isOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault();
    event.currentTarget.click();
  }
}

export function scrollListboxOption(
  list: { querySelector: (selector: string) => Pick<Element, 'scrollIntoView'> | null } | null,
  activeId: string | undefined
): void {
  if (!list || !activeId) {
    return;
  }

  const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(activeId) : activeId;

  list.querySelector(`[id="${escaped}"]`)?.scrollIntoView({ block: 'nearest' });
}
