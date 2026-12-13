import { Dialog, DialogPanel } from '@headlessui/react';
import { useLayoutEffect, useRef, useMemo, useState, type KeyboardEvent } from 'react';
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

/* Zero animation on keyboard-invoked palette per emil-design-eng */
export function CommandPalette({ isOpen, modules, onClose, onNavigate }: CommandPaletteProps) {
  const { t } = useTranslation('nav');
  const { data: session } = useSessionQuery();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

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

  const activeOption = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    activeOption.current?.scrollIntoView({ block: 'nearest' });
  }, [safeIndex, isOpen, filtered]);

  function executeEntry(entry: PaletteEntry) {
    setQuery('');
    setActiveIndex(0);
    onNavigate(entry.section, entry.params);
    onClose();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) {
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(filtered.length ? (safeIndex + 1) % filtered.length : 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(filtered.length ? (safeIndex - 1 + filtered.length) % filtered.length : 0);
    } else if (e.key === 'Enter' && filtered[safeIndex]) {
      e.preventDefault();
      executeEntry(filtered[safeIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  }

  return (
    <Dialog open={isOpen} onClose={onClose} aria-label={t('palette.ariaLabel')}
      className="fixed inset-0 z-[80] flex items-start justify-center bg-zinc-950/40 px-3 pt-[10dvh] dark:bg-black/65">
      <DialogPanel className="ui-card flex max-h-[78dvh] w-full max-w-lg flex-col overflow-hidden p-2">
        <input
          data-autofocus
          role="combobox"
          aria-label={t('palette.ariaLabel')}
          aria-expanded="true"
          aria-controls="command-results"
          aria-activedescendant={filtered.length ? 'command-' + safeIndex : undefined}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder={t('palette.placeholder')}
          className="mb-2 w-full rounded-lg border border-zinc-950/10 bg-zinc-50 px-3 py-2 text-sm text-zinc-950 outline-none focus:border-emerald-500 dark:border-white/10 dark:bg-zinc-950 dark:text-white"
        />
        <div id="command-results" role="listbox" tabIndex={-1} className="min-h-0 space-y-0.5 overflow-y-auto text-sm">
          {filtered.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-zinc-500">{t('palette.empty')}</p>
          ) : (
            filtered.map((entry, idx) => {
              const isHighlighted = idx === safeIndex;

              return (
                <button
                  key={entry.key}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  id={'command-' + idx}
                  ref={isHighlighted ? activeOption : undefined}
                  aria-selected={isHighlighted}
                  onMouseMove={() => setActiveIndex(idx)}
                  onClick={() => executeEntry(entry)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-start text-xs',
                    isHighlighted
                      ? 'bg-emerald-700 font-medium text-white'
                      : 'text-zinc-900 hover:bg-zinc-950/5 dark:text-zinc-100 dark:hover:bg-white/10'
                  )}
                >
                  <span className="truncate">{entry.label}</span>
                  <span
                    className={cn(
                      'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase',
                      isHighlighted
                        ? 'bg-black/10 text-white'
                        : 'bg-zinc-100 text-zinc-500 dark:bg-white/10 dark:text-zinc-400'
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
    </Dialog>
  );
}
