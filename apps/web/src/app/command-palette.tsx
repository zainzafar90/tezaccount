import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useSessionQuery } from '../features/auth/auth.queries';
import type { SmartModulesDto } from '../features/settings/smart-settings.api';
import type { NavigateFn } from './nav-items';
import { CommandPaletteOptions } from './command-palette-options';
import { nextPaletteIndex, filterPaletteEntries } from './command-palette-keys';
import { buildPaletteEntries, buildSearchEntries, type PaletteEntry } from './palette-entries';
import { usePaletteSearch } from './use-palette-search';

export interface CommandPaletteProps {
  isOpen: boolean;
  modules: SmartModulesDto;
  onClose: () => void;
  onNavigate: NavigateFn;
}

export function CommandPalette({ isOpen, modules, onClose, onNavigate }: CommandPaletteProps) {
  const { t } = useTranslation('nav');
  const { data: session } = useSessionQuery();
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const allEntries = useMemo(() => buildPaletteEntries(modules, t, session), [modules, t, session]);
  const hits = usePaletteSearch(query, isOpen, session);
  const searchEntries = useMemo(() => buildSearchEntries(hits, t), [hits, t]);
  const filtered = useMemo(() => filterPaletteEntries(allEntries, searchEntries, query), [allEntries, searchEntries, query]);
  const safeIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : -1;
  const activeEntry = safeIndex >= 0 ? filtered[safeIndex] : undefined;
  const activeOptionId = activeEntry ? `${listId}-${activeEntry.key}` : undefined;

  useEffect(() => {
    if (!activeOptionId) {
      return;
    }

    listRef.current?.querySelector(`[id="${CSS.escape(activeOptionId)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [activeOptionId]);

  function close() {
    setQuery('');
    setActiveIndex(0);
    onClose();
  }

  function executeEntry(entry: PaletteEntry) {
    close();
    onNavigate(entry.section, entry.params);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) {
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();

      if (activeEntry) {
        executeEntry(activeEntry);
      }

      return;
    }

    const next = nextPaletteIndex(event.key, safeIndex, filtered.length);

    if (next !== null) {
      event.preventDefault();
      setActiveIndex(next);
    }
  }

  return (
    <Dialog open={isOpen} onClose={close} className="relative z-[60]">
      <DialogBackdrop className="fixed inset-0 bg-ui-bg-overlay" />
      <div className="fixed inset-0 flex items-start justify-center px-3 pt-[12vh] sm:pt-[14vh]">
        <DialogPanel className="flex max-h-[min(36rem,76dvh)] w-full max-w-xl flex-col overflow-hidden rounded-lg bg-ui-bg-base shadow-elevation-modal">
          <DialogTitle className="sr-only">{t('palette.ariaLabel')}</DialogTitle>
          <div className="flex shrink-0 items-center gap-x-2 border-b border-ui-border-base px-4">
            <Search aria-hidden="true" className="size-4 shrink-0 text-ui-fg-muted" />
            <input
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={activeOptionId}
              aria-autocomplete="list"
              aria-label={t('palette.ariaLabel')}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder={t('palette.placeholder')}
              className="h-12 min-w-0 flex-1 bg-transparent text-base text-ui-fg-base outline-none placeholder:text-ui-fg-muted sm:text-sm"
            />
            <kbd className="hidden rounded-md bg-ui-tag-neutral-bg px-1.5 py-0.5 font-sans text-xs text-ui-fg-muted sm:inline">Esc</kbd>
          </div>
          <CommandPaletteOptions
            listId={listId}
            listRef={listRef}
            entries={filtered}
            activeIndex={safeIndex}
            emptyLabel={t('palette.empty')}
            onHover={setActiveIndex}
            onSelect={executeEntry}
          />
        </DialogPanel>
      </div>
    </Dialog>
  );
}
