import type { KeyboardEvent, RefObject } from 'react';
import { PopoverButton } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from './cn';
import { FIELD_CLASSES } from './field-styles';
import { openTriggerOnArrow } from './listbox-keys';
import type { SelectOption } from './select';

const MAX_CHIPS = 4;

export const MULTI_SELECT_PANEL_CLASSES =
  'z-[80] flex max-h-[min(24rem,var(--anchor-max-height))] w-80 min-w-[var(--button-width)] max-w-[calc(100vw-2rem)] origin-top flex-col overflow-hidden rounded-xl bg-ui-bg-base shadow-elevation-flyout ring-1 ring-black/8 dark:ring-white/10';

export interface MultiSelectTriggerProps {
  ariaLabel: string;
  summary: string;
  selectedCount: number;
  open: boolean;
  compact?: boolean;
  onClear: () => void;
}

export function MultiSelectTrigger({
  ariaLabel, summary, selectedCount, open, compact = false, onClear,
}: MultiSelectTriggerProps) {
  const { t } = useTranslation('ui');
  const hasSelection = selectedCount > 0;
  let padEnd = compact ? 'pe-7' : 'pe-9';

  if (hasSelection) {
    padEnd = compact ? 'pe-12' : 'pe-14';
  }

  const sizeClass = compact
    ? `h-8 py-1 ps-2.5 text-xs font-medium ${padEnd}`
    : `h-10 py-1.5 ps-3.5 text-base/6 sm:h-8 sm:ps-3 sm:text-sm/5 ${padEnd}`;

  return (
    <div className="relative">
      <PopoverButton
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        onKeyDown={(e) => openTriggerOnArrow(e, open)}
        className={cn('group relative flex w-full cursor-pointer items-center gap-2 text-start', FIELD_CLASSES, sizeClass)}
      >
        {hasSelection && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-ui-bg-interactive" />}
        <span className={cn('min-w-0 flex-1 truncate', hasSelection ? 'font-medium text-ui-fg-base' : 'text-ui-fg-muted')}>
          {summary}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute top-1/2 -translate-y-1/2 text-ui-fg-muted transition-transform duration-150 group-hover:text-ui-fg-subtle group-data-open:rotate-180',
            compact ? 'end-2 size-3.5' : 'end-2.5 size-4'
          )}
        />
      </PopoverButton>
      {hasSelection && (
        <button
          type="button"
          aria-label={t('select.clear')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            onClear();
          }}
          className={cn(
            'absolute top-1/2 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-ui-fg-muted hover:bg-ui-tag-neutral-bg hover:text-ui-fg-base',
            compact ? 'end-6' : 'end-8'
          )}
        >
          <X aria-hidden="true" className="size-3" />
        </button>
      )}
    </div>
  );
}

export interface MultiSelectSearchInputProps {
  inputRef: RefObject<HTMLInputElement | null>;
  listId: string;
  activeId?: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}

export function MultiSelectSearchInput({
  inputRef, listId, activeId, value, placeholder, onChange, onKeyDown,
}: MultiSelectSearchInputProps) {
  const { t } = useTranslation('ui');

  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-ui-border-base px-3 py-2">
      <Search aria-hidden="true" className="size-4 shrink-0 text-ui-fg-muted" />
      <input
        ref={inputRef} autoFocus name="multi-select-search" role="combobox"
        aria-expanded="true" aria-autocomplete="list" aria-controls={listId} aria-activedescendant={activeId}
        value={value} placeholder={placeholder} aria-label={placeholder}
        onKeyDown={onKeyDown} onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 bg-transparent text-base/6 text-ui-fg-base outline-none placeholder:text-ui-fg-muted sm:text-sm/5"
      />
      {value.length > 0 && (
        <button
          type="button" aria-label={t('multiSelect.clearSearch')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-ui-fg-muted hover:bg-ui-tag-neutral-bg hover:text-ui-fg-base"
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
      )}
    </div>
  );
}

export function MultiSelectSelectedChips({
  selected, onRemove,
}: { selected: SelectOption[]; onRemove: (option: SelectOption) => void }) {
  const { t } = useTranslation('ui');

  if (selected.length === 0) {
    return null;
  }

  const visible = selected.slice(0, MAX_CHIPS);
  const overflow = selected.length - visible.length;

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-ui-border-base bg-ui-bg-subtle px-2.5 py-1.5">
      {visible.map((opt) => (
        <span key={opt.value} className="inline-flex max-w-44 items-center gap-1 rounded-md bg-ui-bg-base py-0.5 ps-2 pe-1 text-xs font-medium text-ui-fg-base shadow-borders-base">
          <span className="min-w-0 truncate">{opt.label}</span>
          <button
            type="button" aria-label={t('multiSelect.removeOption', { label: opt.label })}
            onMouseDown={(e) => e.preventDefault()} onClick={() => onRemove(opt)}
            className="inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded text-ui-fg-muted hover:bg-ui-tag-neutral-bg hover:text-ui-fg-base"
          >
            <X aria-hidden="true" className="size-3" />
          </button>
        </span>
      ))}
      {overflow > 0 && (
        <span className="rounded-md bg-ui-tag-neutral-bg px-1.5 py-0.5 font-mono-num text-xs font-medium text-ui-fg-subtle">+{overflow}</span>
      )}
    </div>
  );
}

export function MultiSelectOptionRow({
  id, option, isSelected, isActive, onHover, onSelect,
}: { id: string; option: SelectOption; isSelected: boolean; isActive: boolean; onHover: () => void; onSelect: () => void }) {
  return (
    <li
      id={id} role="option" aria-selected={isSelected} data-focus={isActive ? '' : undefined}
      ref={(el) => {
        if (isActive) {
          el?.scrollIntoView({ block: 'nearest' });
        }
      }}
      onMouseEnter={onHover} onMouseDown={(e) => e.preventDefault()} onClick={onSelect}
      className={cn(
        'flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-sm text-ui-fg-base',
        isActive && 'bg-ui-tag-neutral-bg',
        !isActive && isSelected && 'bg-ui-bg-highlight/60'
      )}
    >
      <span className={cn('min-w-0 flex-1 truncate', isSelected ? 'font-medium' : 'font-normal')}>{option.label}</span>
      {option.description && <span className="shrink-0 font-mono-num text-xs text-ui-fg-muted">{option.description}</span>}
      {isSelected
        ? <Check aria-hidden="true" className="ms-auto size-4 shrink-0 text-ui-fg-interactive" />
        : <span aria-hidden="true" className="ms-auto size-4 shrink-0" />}
    </li>
  );
}

export function MultiSelectFooter({ count, clearLabel, onClear }: { count: number; clearLabel: string; onClear: () => void }) {
  const { t } = useTranslation('ui');

  if (count === 0) {
    return null;
  }

  return (
    <div className="flex shrink-0 items-center justify-between gap-2 border-t border-ui-border-base bg-ui-bg-subtle px-2.5 py-1.5">
      <span className="font-mono-num text-xs text-ui-fg-muted">{t('multiSelect.selectedCount', { count })}</span>
      <button type="button" onClick={onClear} className="cursor-pointer rounded-md px-1.5 py-0.5 text-xs font-medium text-ui-fg-interactive hover:bg-ui-tag-neutral-bg">
        {clearLabel}
      </button>
    </div>
  );
}
