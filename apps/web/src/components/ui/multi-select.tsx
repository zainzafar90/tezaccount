import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Popover, PopoverPanel } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import { filterComboboxOptions } from './combobox-filter';
import { clampActiveIndex, nextListboxIndex, scrollListboxOption } from './listbox-keys';
import {
  MULTI_SELECT_PANEL_CLASSES, MultiSelectFooter, MultiSelectOptionRow,
  MultiSelectSearchInput, MultiSelectSelectedChips, MultiSelectTrigger,
} from './multi-select-chrome';
import type { SelectOption } from './select';

export interface MultiSelectProps {
  label?: string;
  ariaLabel?: string;
  value: string[];
  options: SelectOption[];
  allLabel: string;
  countLabel: (count: number) => string;
  clearLabel: string;
  searchPlaceholder?: string;
  compact?: boolean;
  searchable?: boolean;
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

export { stepActiveIndex } from './listbox-keys';

export function MultiSelect(props: MultiSelectProps) {
  const { label, ariaLabel, value, options, allLabel, countLabel, compact = false, className, onChange } = props;
  const resolvedAria = ariaLabel ?? label ?? allLabel;
  const summary = summarizeSelection(value, options, allLabel, countLabel);
  const control = (
    <Popover className={cn('relative', !label && className)}>
      {({ open }) => (
        <>
          <MultiSelectTrigger
            ariaLabel={resolvedAria}
            summary={summary}
            selectedCount={value.length}
            open={open}
            compact={compact}
            onClear={() => onChange([])}
          />
          <PopoverPanel
            anchor={{ to: 'bottom start', gap: 6, padding: 12 }}
            className={MULTI_SELECT_PANEL_CLASSES}
          >
            <MultiSelectPanelBody {...props} ariaLabel={resolvedAria} isOpen={open} />
          </PopoverPanel>
        </>
      )}
    </Popover>
  );

  if (!label) {
    return control;
  }

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <span className="block text-sm font-medium text-ui-fg-base">{label}</span>
      {control}
    </div>
  );
}

function MultiSelectPanelBody({
  ariaLabel, value, options, clearLabel, searchPlaceholder, searchable, isOpen, onChange,
}: MultiSelectProps & { isOpen: boolean }) {
  const { t } = useTranslation('ui');
  const listId = useId();
  const [query, setQuery] = useState('');
  const [rawActiveIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const keyboardNavRef = useRef(false);
  const showSearch = searchable ?? true;
  const { visible } = showSearch ? filterComboboxOptions(options, query, MAX_VISIBLE_OPTIONS) : { visible: options };
  const placeholder = searchPlaceholder ?? t('combobox.placeholder');
  const activeIndex = clampActiveIndex(rawActiveIndex, visible.length);
  const activeId = visible[activeIndex] ? `${listId}-${activeIndex}` : undefined;
  const selectedOptions = value.map((val) => options.find((opt) => opt.value === val) ?? { value: val, label: val });

  useEffect(() => {
    if (!showSearch && isOpen) {
      listRef.current?.focus();
    }
  }, [showSearch, isOpen]);

  useEffect(() => {
    if (!keyboardNavRef.current) {
      return;
    }

    keyboardNavRef.current = false;
    scrollListboxOption(listRef.current, activeId);
  }, [activeId]);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    const next = nextListboxIndex(event.key, activeIndex, visible.length, showSearch && query.length > 0);

    if (next !== null) {
      event.preventDefault();
      keyboardNavRef.current = true;
      setActiveIndex(next);

      return;
    }

    const active = visible[activeIndex];
    const isToggle = event.key === 'Enter' || (!showSearch && event.key === ' ');

    if (isToggle && active) {
      event.preventDefault();
      onChange(toggleValue(value, active.value));
    }
  }

  return (
    <>
      {showSearch && (
        <MultiSelectSearchInput
          inputRef={inputRef} listId={listId} activeId={activeId} value={query} placeholder={placeholder}
          onKeyDown={handleKeyDown}
          onChange={(next) => {
            setQuery(next);
            setActiveIndex(0);
          }}
        />
      )}
      <MultiSelectSelectedChips selected={selectedOptions} onRemove={(opt) => onChange(toggleValue(value, opt.value))} />
      <ul
        ref={listRef} id={listId} role="listbox" tabIndex={showSearch ? undefined : 0}
        aria-activedescendant={showSearch ? undefined : activeId} onKeyDown={showSearch ? undefined : handleKeyDown}
        data-open={isOpen ? '' : undefined} aria-multiselectable="true" aria-label={ariaLabel}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1 outline-none"
      >
        {visible.length === 0 && (
          <li className="px-3 py-2 text-xs text-ui-fg-muted">{t('combobox.noMatches', { query: query.trim() })}</li>
        )}
        {visible.map((opt, idx) => (
          <MultiSelectOptionRow
            key={opt.value} id={`${listId}-${idx}`} option={opt}
            isSelected={value.includes(opt.value)} isActive={idx === activeIndex}
            onHover={() => {
              keyboardNavRef.current = false;
              setActiveIndex(idx);
            }}
            onSelect={() => onChange(toggleValue(value, opt.value))}
          />
        ))}
      </ul>
      <MultiSelectFooter
        count={value.length} clearLabel={clearLabel}
        onClear={() => {
          onChange([]);
          (showSearch ? inputRef.current : listRef.current)?.focus();
        }}
      />
    </>
  );
}
