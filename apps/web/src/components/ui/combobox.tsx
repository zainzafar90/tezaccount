import { useCallback, useEffect, useId, useMemo, useRef, useState, type Ref } from 'react';
import { Combobox as HeadlessCombobox, ComboboxButton, ComboboxInput, ComboboxOption as HeadlessComboboxOption, ComboboxOptions } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';
import { cn } from './cn';
import { filterComboboxOptions, type ComboboxOption } from './combobox-filter';

export type { ComboboxOption } from './combobox-filter';

export interface ComboboxProps {
  id?: string;
  label?: string;
  ariaLabel?: string;
  value: string;
  options: ComboboxOption[];
  placeholder?: string;
  compact?: boolean;
  clearable?: boolean;
  disabled?: boolean;
  loading?: boolean;
  autoFocus?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  totalCount?: number;
  serverFiltered?: boolean;
  className?: string;
  createLabel?: string;
  onCreate?: (query: string) => void;
  onSearchChange?: (query: string) => void;
  onCommitSelect?: (value: string) => void;
  onChange: (value: string) => void;
}

const MAX_VISIBLE_OPTIONS = 80;

export function Combobox({
  id, label, ariaLabel, value, options, placeholder, compact = false, clearable = true,
  disabled = false, loading = false, autoFocus = false, inputRef: externalRef, totalCount,
  serverFiltered = false, className, createLabel, onCreate, onSearchChange, onCommitSelect, onChange,
}: ComboboxProps) {
  const { t } = useTranslation(['ui', 'common']);
  const resolvedPlaceholder = placeholder ?? t('combobox.placeholder');
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const tabCommitBlockedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const selected = useMemo(() => options.find((opt) => opt.value === value) ?? null, [options, value]);
  const { visible, totalMatches } = useMemo(() => {
    if (serverFiltered) {
      return { visible: options.slice(0, MAX_VISIBLE_OPTIONS), totalMatches: totalCount ?? options.length };
    }

    return filterComboboxOptions(options, query, MAX_VISIBLE_OPTIONS, value);
  }, [options, query, value, serverFiltered, totalCount]);

  const setInputEl = useCallback((el: HTMLInputElement | null) => {
    inputRef.current = el;

    if (typeof externalRef === 'function') {
      externalRef(el);
    } else if (externalRef && 'current' in externalRef) {
      externalRef.current = el;
    }
  }, [externalRef]);

  const selectedLabel = selected?.label ?? '';

  useEffect(() => {
    const input = inputRef.current;

    /* Headless skips sync after any input keydown */
    if (input && input !== document.activeElement) {
      input.value = selectedLabel;
    }
  }, [selectedLabel]);

  const showClear = clearable && !disabled && Boolean(value);
  const compactPad = showClear ? 'h-8 py-1 ps-7 pe-12 text-xs font-medium' : 'h-8 py-1 ps-7 pe-7 text-xs font-medium';
  const regularPad = showClear ? 'py-2 ps-8 pe-13 text-base/6 sm:py-1.5 sm:text-[13px]/5' : 'py-2 ps-8 pe-8 text-base/6 sm:py-1.5 sm:text-[13px]/5';
  const inputPad = compact ? compactPad : regularPad;

  const control = (
    <HeadlessCombobox
      immediate
      disabled={disabled}
      value={value}
      onChange={(next) => {
        if (tabCommitBlockedRef.current || next === null) {
          return;
        }

        onChange(next);

        if (next) {
          onCommitSelect?.(next);
        }
      }}
      onClose={() => {
        setQuery('');
        onSearchChange?.('');

        if (inputRef.current) {
          inputRef.current.value = selectedLabel;
        }
      }}
    >
      {({ open }) => (
        <div className={cn('relative', className)}>
          <Search className={cn('pointer-events-none absolute top-1/2 -translate-y-1/2 text-[var(--ui-fg-muted)]', compact ? 'start-2 size-3.5' : 'start-2.5 size-3.5')} />
          <ComboboxInput
            ref={setInputEl}
            id={inputId}
            autoFocus={autoFocus}
            data-unresolved={open || (query.trim().length > 0 && query.trim() !== selectedLabel) ? 'true' : undefined}
            aria-label={ariaLabel ?? label ?? resolvedPlaceholder}
            displayValue={() => (selected ? selected.label : '')}
            onFocus={e => e.currentTarget.select()}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229 || e.nativeEvent.keyCode === 229) {
                return;
              }

              /* Prevent Tab auto-commit and accidental Enter submit */
              if (e.key === 'Tab' && open) {
                tabCommitBlockedRef.current = true;
                queueMicrotask(() => {
                  tabCommitBlockedRef.current = false;
                });
              }

              if (e.key === 'Enter' && !open) {
                e.preventDefault();
              }
            }}
            onChange={(e) => {
              const next = e.target.value;

              setQuery(next);
              onSearchChange?.(next);
            }}
            placeholder={resolvedPlaceholder}
            className={cn(
              'w-full rounded-md border border-[var(--ui-border-base)] bg-[var(--ui-bg-field)] text-[var(--ui-fg-base)] transition-[background-color,border-color,box-shadow] placeholder:text-[var(--ui-fg-muted)] hover:bg-[var(--ui-bg-field-hover)] focus:border-emerald-600 focus:bg-[var(--ui-bg-base)] focus:shadow-[var(--ui-shadow-focus)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:focus:border-emerald-500',
              inputPad
            )}
          />
          {showClear && (
            <button
              type="button" aria-label={t('combobox.clear')} onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                setQuery('');
                onSearchChange?.('');
                onChange('');
              }}
              className={cn(
                'absolute top-1/2 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-muted)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]',
                compact ? 'end-6' : 'end-7'
              )}
            >
              <X className="size-3" />
            </button>
          )}
          <ComboboxButton aria-label={t('combobox.toggleOptions')} className="group absolute inset-y-0 end-0 flex cursor-pointer items-center pe-2 text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg-base)]">
            <ChevronDown className={cn('transition-transform duration-150', open && 'rotate-180', compact ? 'size-3.5' : 'size-4')} />
          </ComboboxButton>

          <ComboboxOptions
            modal={false}
            anchor={{ to: 'bottom start', gap: 4, padding: 12 }}
            className="z-[80] max-h-64 min-w-[var(--input-width)] max-w-[calc(100vw-2rem)] origin-top overflow-y-auto rounded-lg bg-[var(--ui-bg-base)] p-1 shadow-[var(--ui-elevation-flyout)] empty:invisible focus:outline-none"
          >
            {loading && <div className="px-2.5 py-2 text-xs text-[var(--ui-fg-muted)]">{t('common:states.searching')}</div>}
            {!loading && visible.length === 0 && (
              <div className="px-2.5 py-2 text-xs text-[var(--ui-fg-muted)]">{t('combobox.noMatches', { query: query.trim() })}</div>
            )}
            {!loading && visible.length > 0 && visible.map((opt) => (
              <HeadlessComboboxOption
                key={opt.value}
                value={opt.value}
                className="group/opt flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[13px]/5 text-[var(--ui-fg-base)] transition-colors data-focus:bg-[var(--ui-bg-base-hover)]"
              >
                <Check className="size-3.5 shrink-0 text-emerald-600 opacity-0 group-data-selected/opt:opacity-100 dark:text-emerald-400" />
                <span className="min-w-0 flex-1 truncate font-medium">{opt.label}</span>
                {opt.description && <span className="shrink-0 font-mono-num text-[11px] text-[var(--ui-fg-muted)]">{opt.description}</span>}
              </HeadlessComboboxOption>
            ))}
            {onCreate && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onCreate(query.trim())}
                className="mt-1 flex w-full cursor-pointer items-center gap-2 rounded-md border-t border-[var(--ui-border-base)] px-2 py-1.5 text-start text-xs font-medium text-emerald-700 hover:bg-[var(--ui-bg-base-hover)] dark:text-emerald-400"
              >
                <Plus className="size-3.5 shrink-0" />
                {createLabel}
              </button>
            )}
            {totalMatches > MAX_VISIBLE_OPTIONS && (
              <div className="border-t border-[var(--ui-border-base)] px-2 py-1.5 text-[11px] text-[var(--ui-fg-muted)]">
                {t('combobox.showingLimit', { shown: MAX_VISIBLE_OPTIONS, total: totalMatches.toLocaleString() })}
              </div>
            )}
          </ComboboxOptions>
        </div>
      )}
    </HeadlessCombobox>
  );

  if (!label) {
    return control;
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="block text-xs/5 font-medium text-[var(--ui-fg-subtle)]">{label}</label>
      {control}
    </div>
  );
}
