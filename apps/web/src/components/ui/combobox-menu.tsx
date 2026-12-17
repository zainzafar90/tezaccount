import { ComboboxOption as HeadlessComboboxOption, ComboboxOptions } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import { Check, Plus } from 'lucide-react';
import type { ComboboxOption } from './combobox-filter';

export const MAX_VISIBLE_OPTIONS = 250;

interface ComboboxMenuProps {
  options: ComboboxOption[];
  totalMatches: number;
  query: string;
  loading: boolean;
  createLabel?: string;
  onCreate?: (query: string) => void;
}

export function ComboboxMenu({ options, totalMatches, query, loading, createLabel, onCreate }: ComboboxMenuProps) {
  const { t } = useTranslation(['ui', 'common']);

  return (
    <ComboboxOptions
      modal={false}
      anchor={{ to: 'bottom start', gap: 6, padding: 12 }}
      className="z-[80] max-h-64 min-w-[var(--input-width)] max-w-[calc(100vw-2rem)] origin-top overflow-y-auto rounded-xl bg-ui-bg-base p-1 shadow-elevation-flyout ring-1 ring-black/8 empty:invisible focus:outline-none dark:ring-white/10"
    >
      {loading && <div className="px-3 py-2 text-xs text-ui-fg-muted">{t('common:states.searching')}</div>}
      {!loading && options.length === 0 && (
        <div className="px-3 py-2 text-xs text-ui-fg-muted">{t('combobox.noMatches', { query: query.trim() })}</div>
      )}
      {!loading && options.length > 0 && options.map((opt) => (
        <HeadlessComboboxOption
          key={opt.value}
          value={opt.value}
          className="group/opt flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-ui-fg-base data-focus:bg-ui-tag-neutral-bg"
        >
          <span className="min-w-0 flex-1 truncate group-data-selected/opt:font-medium">{opt.label}</span>
          {opt.description && <span className="shrink-0 font-mono-num text-[11px] text-ui-fg-muted">{opt.description}</span>}
          <Check aria-hidden="true" className="ms-auto size-4 shrink-0 text-ui-fg-interactive opacity-0 group-data-selected/opt:opacity-100" />
        </HeadlessComboboxOption>
      ))}
      {onCreate && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onCreate(query.trim())}
          className="mt-1 flex w-full cursor-pointer items-center gap-2 rounded-md border-t border-ui-border-base px-2 py-1.5 text-start text-sm font-medium text-ui-fg-interactive hover:bg-ui-bg-base-hover"
        >
          <Plus className="size-3.5 shrink-0" />
          {createLabel}
        </button>
      )}
      {totalMatches > MAX_VISIBLE_OPTIONS && (
        <div className="border-t border-ui-border-base px-2.5 py-1.5 text-[11px] text-ui-fg-muted">
          {t('combobox.showingLimit', { shown: MAX_VISIBLE_OPTIONS, total: totalMatches.toLocaleString() })}
        </div>
      )}
    </ComboboxOptions>
  );
}
