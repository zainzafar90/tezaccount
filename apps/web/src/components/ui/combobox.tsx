import { useEffect, useId, useMemo, useRef, useState, type Ref } from 'react';
import { Combobox as HeadlessCombobox, ComboboxButton, ComboboxInput } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Search, X } from 'lucide-react';
import { cn } from './cn';
import { FIELD_CLASSES } from './field-styles';
import { filterComboboxOptions, type ComboboxOption } from './combobox-filter';
import { ComboboxMenu, MAX_VISIBLE_OPTIONS } from './combobox-menu';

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
  const latestLabelRef = useRef(selectedLabel);

  latestLabelRef.current = selectedLabel;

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

        const nextOpt = options.find((opt) => opt.value === next);

        latestLabelRef.current = nextOpt?.label ?? '';
        onChange(next);

        if (next) {
          onCommitSelect?.(next);
        }
      }}
      onClose={() => {
        setQuery('');
        onSearchChange?.('');

        if (inputRef.current) {
          inputRef.current.value = latestLabelRef.current;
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
            className={cn('w-full placeholder:text-ui-fg-muted', FIELD_CLASSES, inputPad)}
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
          <ComboboxMenu
            options={visible}
            totalMatches={totalMatches}
            query={query}
            loading={loading}
            createLabel={createLabel}
            onCreate={onCreate}
          />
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
