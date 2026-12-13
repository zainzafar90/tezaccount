import { useEffect, useRef, useState } from 'react';
import { Keyboard } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { Button } from '../../components/ui/button';
import { hasOpenOverlay, isEditableTarget, isEmptyPosSearchTarget, isMacPlatform } from './use-pos-shortcuts';

interface ShortcutRow {
  labelKey: ParseKeys<'pos'>;
  keys: string[];
}

function buildShortcutRows(isMac: boolean): ShortcutRow[] {
  return [
    { labelKey: 'shortcuts.search', keys: isMac ? ['/', '⌘/'] : ['/', 'Ctrl+/', 'F2'] },
    { labelKey: 'shortcuts.multiply', keys: ['3*code', '↵'] },
    { labelKey: 'shortcuts.browseAdd', keys: ['↑↓←→', '↵'] },
    { labelKey: 'shortcuts.adjustQty', keys: ['+', '-'] },
    { labelKey: 'shortcuts.tender', keys: isMac ? ['⌥P'] : ['Alt+P', 'F4'] },
    { labelKey: 'shortcuts.customer', keys: isMac ? ['⌥C'] : ['Alt+C'] },
    { labelKey: 'shortcuts.mode', keys: isMac ? ['⌥M'] : ['Alt+M'] },
    { labelKey: 'shortcuts.toggleView', keys: isMac ? ['⌥G'] : ['Alt+G'] },
    { labelKey: 'shortcuts.clearCart', keys: isMac ? ['⌥X'] : ['Alt+X'] },
    { labelKey: 'shortcuts.sell', keys: isMac ? ['⌘↵', '⇧↵', 'F9'] : ['Ctrl+↵', 'Shift+↵', 'F9'] },
    { labelKey: 'shortcuts.clearSearch', keys: ['Esc'] },
  ];
}

const KEYCAP_CLS = 'inline-flex min-w-6 items-center justify-center rounded-md border border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ui-fg-subtle)]';

export function PosShortcutsPopover() {
  const { t } = useTranslation('pos');
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const rows = buildShortcutRows(isMacPlatform());

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (hasOpenOverlay()) {
        return;
      }

      const canToggleHelp = !isEditableTarget(event.target) || isEmptyPosSearchTarget(event.target);

      if (event.key === '?' && !event.metaKey && !event.ctrlKey && !event.altKey && canToggleHelp) {
        event.preventDefault();
        setOpen((v) => !v);

        return;
      }

      if (open && event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        const searchEl = document.querySelector<HTMLInputElement>('[data-pos-search="true"]');

        searchEl?.focus();
      }
    }

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    function onDocClick(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', onDocClick);

    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return (
    <div ref={wrapRef} className="relative hidden sm:inline-block">
      <Button
        size="sm"
        variant="outline"
        aria-label={t('shortcuts.title')}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={t('shortcuts.title')}
        data-pos-shortcuts-trigger="true"
        className="px-2.5"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((v) => !v)}
      >
        <Keyboard className="size-4 text-zinc-600 dark:text-zinc-300" />
      </Button>

      {open && (
        <div
          role="dialog"
          aria-label={t('shortcuts.title')}
          data-pos-shortcuts-popover="true"
          className="absolute top-full end-0 z-40 mt-2 w-80 rounded-lg border border-[var(--ui-border-base)] bg-[var(--ui-bg-base)] p-3.5 shadow-[var(--ui-elevation-flyout)]"
        >
          <div className="mb-2.5 flex items-center justify-between border-b border-[var(--ui-border-base)] pb-2">
            <span className="text-xs font-medium text-[var(--ui-fg-base)]">
              {t('shortcuts.title')}
            </span>
            <span className="text-[11px] text-[var(--ui-fg-muted)]">
              {t('shortcuts.toggleHint')}
            </span>
          </div>

          <dl className="space-y-2">
            {rows.map((row) => (
              <div key={row.labelKey} className="flex items-center justify-between gap-3 text-xs">
                <dt className="text-[var(--ui-fg-subtle)]">{t(row.labelKey)}</dt>
                <dd className="flex shrink-0 items-center gap-1" dir="ltr">
                  {row.keys.map((key) => (
                    <kbd key={key} className={KEYCAP_CLS}>
                      {key}
                    </kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}
