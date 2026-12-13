import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Dialog, DialogBackdrop, DialogPanel } from '@headlessui/react';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../components/ui/cn';
import { useSessionQuery } from '../features/auth/auth.queries';
import type { SmartModulesDto } from '../features/settings/smart-settings.api';
import type { NavigateFn } from './nav-items';
import { buildPaletteEntries, buildSearchEntries, type PaletteEntry } from './palette-entries';
import { usePaletteSearch } from './use-palette-search';

export interface CommandPaletteProps {
  isOpen: boolean;
  modules: SmartModulesDto;
  onClose: () => void;
  onNavigate: NavigateFn;
}

/* Zero animation on keyboard-invoked palette */
export function CommandPalette({ isOpen, modules, onClose, onNavigate }: CommandPaletteProps) {
  const { t } = useTranslation('nav');
  const { data: session } = useSessionQuery();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const keyboardNavRef = useRef(false);

  const allEntries = useMemo(() => buildPaletteEntries(modules, t, session), [modules, t, session]);
  const hits = usePaletteSearch(query, isOpen, session);
  const searchEntries = useMemo(() => buildSearchEntries(hits, t), [hits, t]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();

    if (!term) {
      return allEntries;
    }

    const matched = allEntries.filter(
      (entry) => entry.label.toLowerCase().includes(term) || entry.badge.toLowerCase().includes(term)
    );

    return [...matched, ...searchEntries];
  }, [allEntries, searchEntries, query]);

  const safeIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setActiveIndex(0);

      return;
    }

    const activeEl = optionRefs.current.get(safeIndex);

    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, safeIndex]);

  if (!isOpen) {
    return null;
  }

  function closePalette() {
    setQuery('');
    setActiveIndex(0);
    onClose();
  }

  function executeEntry(entry: PaletteEntry) {
    setQuery('');
    setActiveIndex(0);
    onNavigate(entry.section, entry.params);
    onClose();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) {
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      keyboardNavRef.current = true;
      setActiveIndex(filtered.length === 0 ? 0 : (safeIndex + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      keyboardNavRef.current = true;
      setActiveIndex(filtered.length === 0 ? 0 : (safeIndex - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter' && filtered[safeIndex]) {
      e.preventDefault();
      executeEntry(filtered[safeIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePalette();
    }
  }

  return (
    <Dialog open={isOpen} onClose={closePalette} initialFocus={inputRef} aria-label={t('palette.ariaLabel')} className="relative z-50">
      <DialogBackdrop className="fixed inset-0 bg-zinc-950/40 dark:bg-zinc-950/70" />
      <div className="fixed inset-0 z-10 flex items-start justify-center px-3 pt-20">
        <DialogPanel className="flex max-h-[70vh] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-[var(--ui-bg-base)] shadow-[var(--ui-elevation-modal)]">
          <div className="relative flex items-center border-b border-[var(--ui-border-base)] px-3">
            <Search className="size-4 shrink-0 text-[var(--ui-fg-muted)]" />
            <input
              ref={inputRef}
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls="command-palette-listbox"
              aria-activedescendant={filtered[safeIndex] ? `command-palette-opt-${safeIndex}` : undefined}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder={t('palette.placeholder')}
              className="w-full bg-transparent px-2.5 py-3 text-[13px]/5 text-[var(--ui-fg-base)] outline-none placeholder:text-[var(--ui-fg-muted)]"
            />
            <kbd className="shrink-0 rounded bg-[var(--ui-bg-subtle)] px-1.5 py-0.5 font-mono-num text-[10px] text-[var(--ui-fg-muted)] shadow-[var(--ui-shadow-btn-neutral)]">
              ESC
            </kbd>
          </div>
          <div
            id="command-palette-listbox"
            role="listbox"
            onMouseMove={() => {
              keyboardNavRef.current = false;
            }}
            className="max-h-[52vh] space-y-0.5 overflow-y-auto p-1.5"
          >
            {filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-[var(--ui-fg-muted)]">{t('palette.empty')}</p>
            ) : (
              filtered.map((entry, idx) => {
                const isHighlighted = idx === safeIndex;

                return (
                  <button
                    key={entry.key}
                    id={`command-palette-opt-${idx}`}
                    ref={(el) => {
                      if (el) {
                        optionRefs.current.set(idx, el);
                      } else {
                        optionRefs.current.delete(idx);
                      }
                    }}
                    type="button"
                    role="option"
                    aria-selected={isHighlighted}
                    onMouseEnter={() => {
                      if (!keyboardNavRef.current) {
                        setActiveIndex(idx);
                      }
                    }}
                    onClick={() => executeEntry(entry)}
                    className={cn(
                      'flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-start text-[13px]/5 transition-colors',
                      isHighlighted
                        ? 'bg-emerald-700 font-medium text-white'
                        : 'text-[var(--ui-fg-base)] hover:bg-[var(--ui-bg-base-hover)]'
                    )}
                  >
                    <span className="truncate">{entry.label}</span>
                    <span
                      className={cn(
                        'shrink-0 rounded px-1.5 py-0.5 text-[11px]/4 font-medium',
                        isHighlighted
                          ? 'bg-emerald-950/60 text-white'
                          : 'border border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] text-[var(--ui-fg-muted)]'
                      )}
                    >
                      {entry.badge}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
}
