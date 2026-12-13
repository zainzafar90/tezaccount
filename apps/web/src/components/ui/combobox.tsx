import { useEffect, useId, useMemo, useRef, useState, type Ref } from 'react';
import { Combobox as HeadlessCombobox, ComboboxButton, ComboboxInput, ComboboxOption as HeadlessComboboxOption, ComboboxOptions } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';
import { cn } from './cn';
import { FIELD_CLASSES } from './field-styles';
import { filterComboboxOptions, type ComboboxOption } from './combobox-filter';

export type { ComboboxOption } from './combobox-filter';

export interface ComboboxProps {
  id?: string; label?: string; ariaLabel?: string; value: string; options: ComboboxOption[];
  placeholder?: string; compact?: boolean; clearable?: boolean; disabled?: boolean; autoFocus?: boolean;
  inputRef?: Ref<HTMLInputElement>; loading?: boolean; totalCount?: number; serverFiltered?: boolean;
  className?: string; createLabel?: string;
  onCreate?: (query: string) => void;
  onSearchChange?: (query: string) => void;
  onCommitSelect?: (value: string) => void;
  onChange: (value: string) => void;
}

const MAX_VISIBLE_OPTIONS = 80;

function assignRef(ref: Ref<HTMLInputElement> | undefined, node: HTMLInputElement | null) {
  if (typeof ref === 'function') {
    ref(node);
  } else if (ref) {
    ref.current = node;
  }
}

export function Combobox({
  id, label, ariaLabel, value, options, placeholder, compact = false, clearable = true,
  disabled = false, autoFocus = false, inputRef: externalRef, loading = false, totalCount,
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
  const regularPad = showClear ? 'h-10 py-1.5 ps-9 pe-14 text-base/6 sm:h-8 sm:ps-8 sm:text-sm/5' : 'h-10 py-1.5 ps-9 pe-9 text-base/6 sm:h-8 sm:ps-8 sm:text-sm/5';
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
          <Search className={cn('pointer-events-none absolute top-1/2 -translate-y-1/2 text-ui-fg-muted', compact ? 'start-2 size-3.5' : 'start-2.5 size-4 sm:size-3.5')} />
          <ComboboxInput
            ref={(node: HTMLInputElement | null) => {
              inputRef.current = node;
              assignRef(externalRef, node);
            }}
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
              'w-full placeholder:text-ui-fg-muted', FIELD_CLASSES,
              inputPad
            )}
          />
          {showClear && (
            <button
              type="button"
              aria-label={t('combobox.clear')}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                setQuery('');
                onSearchChange?.('');
                onChange('');
              }}
              className={cn(
                'absolute top-1/2 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-ui-fg-muted transition-colors hover:bg-ui-bg-base-hover hover:text-ui-fg-subtle',
                compact ? 'end-6' : 'end-8'
              )}
            >
              <X className="size-3" />
            </button>
          )}
          <ComboboxButton
            aria-label={t('combobox.toggleOptions')}
            className={cn('group absolute inset-y-0 end-0 flex cursor-pointer items-center text-ui-fg-muted hover:text-ui-fg-subtle', compact ? 'pe-2' : 'pe-2.5')}
          >
            <ChevronDown className={cn('transition-transform duration-150', open && 'rotate-180', compact ? 'size-3.5' : 'size-4')} />
          </ComboboxButton>

          <ComboboxOptions
            modal={false}
            anchor={{ to: 'bottom start', gap: 6, padding: 12 }}
            className="z-[80] max-h-64 min-w-[var(--input-width)] max-w-[calc(100vw-2rem)] origin-top overflow-y-auto rounded-lg bg-ui-bg-base p-1 shadow-elevation-flyout empty:invisible focus:outline-none"
          >
            {loading && <div className="px-3 py-2 text-xs text-ui-fg-muted">{t('common:states.searching')}</div>}
            {!loading && visible.length === 0 && (
              <div className="px-3 py-2 text-xs text-ui-fg-muted">{t('combobox.noMatches', { query: query.trim() })}</div>
            )}
            {!loading && visible.length > 0 && visible.map((opt) => (
              <HeadlessComboboxOption
                key={opt.value}
                value={opt.value}
                className="group/opt flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ui-fg-base transition-colors data-focus:bg-ui-bg-base-hover"
              >
                <Check className="size-3.5 shrink-0 text-ui-fg-interactive opacity-0 group-data-selected/opt:opacity-100" />
                <span className="min-w-0 flex-1 truncate font-medium">{opt.label}</span>
                {opt.description && <span className="shrink-0 font-mono-num text-[11px] text-ui-fg-muted">{opt.description}</span>}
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
        </div>
      )}
    </HeadlessCombobox>
  );

  if (!label) {
    return control;
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="block text-sm font-medium text-ui-fg-base">{label}</label>
      {control}
    </div>
  );
}
