const MULTIPLIER_RE = /^(\d{1,3})\*(.*)$/;

interface PosKeyLike {
  key: string; keyCode: number; shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean;
  preventDefault: () => void; nativeEvent: { isComposing?: boolean; keyCode?: number };
}

export type GridNavDirection = 'left' | 'right' | 'up' | 'down';

export interface PosCatalogKeyboardHandle {
  move: (dir: GridNavDirection) => void; addHighlighted: () => void; typeChar: (ch: string) => void; hasSearchText: () => boolean;
}

export function isImeKey(e: Pick<PosKeyLike, 'keyCode' | 'nativeEvent'>): boolean {
  return Boolean(e.nativeEvent.isComposing || e.keyCode === 229 || e.nativeEvent.keyCode === 229);
}

export function isPlainEnter(e: Pick<PosKeyLike, 'key' | 'shiftKey' | 'metaKey' | 'ctrlKey' | 'altKey'>): boolean {
  return e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey;
}

export function submitOnEnterKeyDown(e: PosKeyLike, onSubmit?: () => void): void {
  if (!isImeKey(e) && e.key === 'Enter' && onSubmit) {
    e.preventDefault();
    onSubmit();
  }
}

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }

  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

export function parsePosSearchQuery(raw: string): { qty: number; term: string } {
  const trimmed = raw.trim();
  const match = MULTIPLIER_RE.exec(trimmed);

  if (!match) {
    return { qty: 1, term: trimmed };
  }

  const parsedQty = Number(match[1]);

  if (!Number.isFinite(parsedQty) || parsedQty < 1) {
    return { qty: 1, term: trimmed };
  }

  return { qty: Math.min(parsedQty, 999), term: (match[2] ?? '').trim() };
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  const tag = target.tagName;

  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function hasOpenOverlay(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }

  const nodes = document.querySelectorAll(
    '[role="listbox"], [role="menu"], [role="dialog"]:not([data-pos-shortcuts-popover="true"]), [aria-modal="true"]:not([data-pos-shortcuts-popover="true"])'
  );

  for (const node of nodes) {
    if (node.hasAttribute('data-closed') || node.hasAttribute('data-leave') || node.getAttribute('aria-hidden') === 'true' || node.hasAttribute('hidden')) {
      continue;
    }

    const role = node.getAttribute('role');

    if (role === 'listbox' && !node.hasAttribute('data-open')) {
      continue;
    }

    if (role === 'dialog' || node.getAttribute('aria-modal') === 'true') {
      const style = typeof window !== 'undefined' ? window.getComputedStyle(node) : null;

      if (!style || (style.display !== 'none' && style.visibility !== 'hidden')) {
        return true;
      }

      continue;
    }

    const rect = node.getBoundingClientRect();

    if (rect.width > 0 && rect.height > 0) {
      return true;
    }
  }

  return false;
}

export function isEmptyPosSearchTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement && target.dataset.posSearch === 'true' && target.value.length === 0;
}

export function canMovePosFocus(el: HTMLInputElement | null): boolean {
  return typeof document === 'undefined' || !document.activeElement || document.activeElement === document.body || document.activeElement === el;
}

export function schedulePosFocus(check: () => boolean, run: () => void) {
  globalThis.requestAnimationFrame(() => {
    if (check()) {
      run();
    }
  });
}

export function measureGridColumns(gridEl: HTMLElement | null): number {
  if (!gridEl || typeof window === 'undefined') {
    return 1;
  }

  const cols = window.getComputedStyle(gridEl).gridTemplateColumns.trim().split(/\s+/).filter(Boolean).length;

  return Math.max(1, cols);
}

export function stepGridIndex(current: number, total: number, cols: number, dir: GridNavDirection): number {
  if (total <= 0) {
    return 0;
  }

  const safe = Math.min(Math.max(current, 0), total - 1);

  if (dir === 'right') {
    return (safe + 1) % total;
  }

  if (dir === 'left') {
    return (safe - 1 + total) % total;
  }

  if (dir === 'down') {
    const next = safe + cols;

    return next < total ? next : safe % cols;
  }

  const prev = safe - cols;

  if (prev >= 0) {
    return prev;
  }

  const col = safe % cols;
  const lastRowStart = Math.floor((total - 1) / cols) * cols;

  return lastRowStart + col < total ? lastRowStart + col : Math.max(0, lastRowStart - cols + col);
}
