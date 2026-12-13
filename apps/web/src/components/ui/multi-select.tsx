import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from './cn';
import { FIELD_CLASSES } from './field-styles';
import { filterComboboxOptions } from './combobox-filter';
import type { SelectOption } from './select';

export interface MultiSelectProps {
  ariaLabel: string;
  value: string[];
  options: SelectOption[];
  allLabel: string;
  countLabel: (count: number) => string;
  clearLabel: string;
  searchPlaceholder?: string;
  className?: string;
  onChange: (value: string[]) => void;
}

const MAX_VISIBLE_OPTIONS = 200;

export function summarizeSelection(value: string[], options: SelectOption[], allLabel: string, countLabel: (count: number) => string): string {
  if (value.length === 0) {
    return allLabel;
  }

  if (value.length === 1) {
    return options.find((opt) => opt.value === value[0])?.label ?? allLabel;
  }

  return countLabel(value.length);
}

export function toggleValue(value: string[], next: string): string[] {
  return value.includes(next) ? value.filter((v) => v !== next) : [...value, next];
}

export function stepActiveIndex(index: number, count: number, delta: number): number {
  if (count === 0) {
    return 0;
  }

  return (index + delta + count) % count;
}

export function MultiSelect(props: MultiSelectProps) {
  const { ariaLabel, value, options, allLabel, countLabel, className } = props;
  const summary = summarizeSelection(value, options, allLabel, countLabel);

  return (
    <Popover className={cn('relative', className)}>
      <PopoverButton
        aria-label={ariaLabel}
        className={cn('group relative flex w-full cursor-pointer items-center justify-between gap-2 py-2.5 ps-3.5 pe-9 text-start text-base/6 sm:py-1.5 sm:ps-3 sm:text-sm/5', FIELD_CLASSES)}
      >
        <span className="truncate font-medium">{summary}</span>
        <span className="pointer-events-none absolute inset-y-0 end-0 flex items-center pe-2.5">
          <ChevronDown className="size-4 text-ui-fg-muted transition-transform duration-150 group-data-open:rotate-180" />
        </span>
      </PopoverButton>

      <PopoverPanel
        transition
        anchor={{ to: 'bottom start', gap: 6, padding: 12 }}
        className="z-[80] flex max-h-[min(22rem,var(--anchor-max-height))] w-80 min-w-[var(--button-width)] max-w-[calc(100vw-2rem)] origin-top flex-col rounded-lg bg-ui-bg-base p-1 shadow-elevation-flyout transition-[transform,opacity] duration-150 ease-out data-closed:scale-95 data-closed:opacity-0"
      >
        {({ open }) => <MultiSelectPanelBody {...props} isOpen={open} />}
      </PopoverPanel>
    </Popover>
  );
}

function MultiSelectPanelBody({ ariaLabel, value, options, clearLabel, searchPlaceholder, isOpen, onChange }: MultiSelectProps & { isOpen: boolean }) {
  const { t } = useTranslation('ui');
  const listId = useId();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { visible } = filterComboboxOptions(options, query, MAX_VISIBLE_OPTIONS);
  const placeholder = searchPlaceholder ?? t('combobox.placeholder');
  const activeId = visible[activeIndex] ? `${listId}-${activeIndex}` : undefined;

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((idx) => stepActiveIndex(idx, visible.length, event.key === 'ArrowDown' ? 1 : -1));

      return;
    }

    const active = visible[activeIndex];

    if (event.key === 'Enter' && active) {
      event.preventDefault();
      onChange(toggleValue(value, active.value));
    }
  }

  return (
    <>
      <div className="relative mb-1 shrink-0">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ui-fg-muted" />
        <input
          ref={inputRef}
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={activeId}
          value={query}
          placeholder={placeholder}
          aria-label={placeholder}
          onKeyDown={handleKeyDown}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          className="w-full rounded-lg bg-ui-tag-neutral-bg py-1.5 ps-8 pe-2.5 text-sm text-ui-fg-base outline-none placeholder:text-ui-fg-muted"
        />
      </div>
      {value.length > 0 && (
        <button
          type="button"
          onClick={() => {
            onChange([]);
            inputRef.current?.focus();
          }}
          className="mb-1 w-full shrink-0 cursor-pointer rounded-lg px-2.5 py-1.5 text-start text-xs font-medium text-ui-fg-interactive hover:bg-ui-bg-base-hover sm:text-sm/5"
        >
          {clearLabel}
        </button>
      )}
      <ul id={listId} role="listbox" data-open={isOpen ? '' : undefined} aria-multiselectable="true" aria-label={ariaLabel} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {visible.length === 0 && (
          <li className="px-3 py-2 text-xs text-ui-fg-muted">{t('combobox.noMatches', { query: query.trim() })}</li>
        )}
        {visible.map((opt, idx) => {
          const isOn = value.includes(opt.value);
          const isActive = idx === activeIndex;

          return (
            <li
              key={opt.value}
              id={`${listId}-${idx}`}
              role="option"
              aria-selected={isOn}
              ref={(el) => {
                if (isActive) {
                  el?.scrollIntoView({ block: 'nearest' });
                }
              }}
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChange(toggleValue(value, opt.value))}
              className={cn(
                'flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-ui-fg-base sm:text-sm/5',
                isActive && 'bg-ui-tag-neutral-bg'
              )}
            >
              <span className={cn('flex size-4 shrink-0 items-center justify-center rounded border', isOn ? 'border-ui-bg-interactive bg-ui-bg-interactive' : 'border-ui-border-strong bg-ui-bg-field')}>
                {isOn && <Check className="size-3 text-ui-fg-on-color" />}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{opt.label}</span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
