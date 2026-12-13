import { lazy, Suspense, useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { CalendarDays, X } from 'lucide-react';
import { DEFAULT_DISPLAY_DATE_FORMAT, formatDisplayDate } from '../../app/format-date';
import { useSmartSettings } from '../../features/settings/smart-settings.queries';
import { cn } from './cn';
import { parseIsoDate, toIsoDate } from './date-picker-utils';

const LazyCalendar = lazy(() => import('./calendar').then((m) => ({ default: m.Calendar })));

export interface DatePickerProps {
  id?: string;
  label?: string;
  ariaLabel?: string;
  value: string;
  min?: string;
  max?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
  onChange: (isoDate: string) => void;
}

export function DatePicker({
  id,
  label,
  ariaLabel,
  value,
  min,
  max,
  placeholder,
  required = false,
  disabled = false,
  compact = false,
  className,
  onChange,
}: DatePickerProps) {
  const { t } = useTranslation('ui');
  const resolvedPlaceholder = placeholder ?? t('datePicker.placeholder');
  const fallbackId = useId();
  const controlId = id ?? fallbackId;
  const smartQuery = useSmartSettings();
  const dateFormat = smartQuery.data?.preferences.dateFormat ?? DEFAULT_DISPLAY_DATE_FORMAT;
  const selected = useMemo(() => parseIsoDate(value), [value]);
  const minDate = useMemo(() => (min ? parseIsoDate(min) : undefined), [min]);
  const maxDate = useMemo(() => (max ? parseIsoDate(max) : undefined), [max]);
  const displayLabel = selected ? formatDisplayDate(toIsoDate(selected), dateFormat) : '';
  const triggerSize = compact
    ? 'h-8 py-1 ps-2.5 pe-2.5 text-xs'
    : 'py-2 ps-2.5 pe-2.5 text-base/6 sm:py-1.5 sm:text-[13px]/5';

  const control = (
    <Popover className={cn('relative', className)}>
      {({ close }) => (
        <>
          <div className="relative flex items-center">
            {required && (
              <input
                type="text"
                tabIndex={-1}
                aria-hidden="true"
                required
                value={selected ? value : ''}
                onChange={() => undefined}
                className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
              />
            )}
            <PopoverButton
              id={controlId}
              disabled={disabled}
              aria-label={ariaLabel ?? label ?? resolvedPlaceholder}
              className={cn(
                'group flex w-full cursor-pointer items-center gap-2 rounded-md border border-[var(--ui-border-base)] bg-[var(--ui-bg-field)] text-start transition-[background-color,border-color,box-shadow] hover:bg-[var(--ui-bg-field-hover)] focus:outline-none data-focus:border-emerald-600 data-focus:bg-[var(--ui-bg-base)] data-focus:shadow-[var(--ui-shadow-focus)] data-open:border-emerald-600 disabled:cursor-not-allowed disabled:opacity-50 dark:data-focus:border-emerald-500 dark:data-open:border-emerald-500',
                triggerSize,
                !required && selected && 'pe-7'
              )}
            >
              <CalendarDays
                className={cn(
                  'shrink-0 text-[var(--ui-fg-muted)] transition-colors group-hover:text-[var(--ui-fg-subtle)] group-data-open:text-emerald-600 dark:group-data-open:text-emerald-400',
                  compact ? 'size-3.5' : 'size-4'
                )}
              />
              {displayLabel ? (
                <span className="font-mono-num min-w-0 flex-1 truncate font-medium text-[var(--ui-fg-base)]">
                  {displayLabel}
                </span>
              ) : (
                <span className="min-w-0 flex-1 truncate text-[var(--ui-fg-muted)]">
                  {resolvedPlaceholder}
                </span>
              )}
            </PopoverButton>

            {!required && !disabled && selected && (
              <button
                type="button"
                aria-label={t('datePicker.clearDate')}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange('');
                }}
                className="absolute end-1.5 inline-flex size-5 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-muted)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]"
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          <PopoverPanel
            transition
            anchor={{ to: 'bottom start', gap: 4, padding: 12 }}
            className="z-[80] origin-top rounded-lg bg-[var(--ui-bg-base)] shadow-[var(--ui-elevation-flyout)] transition-[transform,opacity] duration-150 ease-out focus:outline-none data-closed:scale-95 data-closed:opacity-0"
          >
            <Suspense fallback={<div className="h-[312px] w-[276px] p-3 text-xs text-[var(--ui-fg-muted)]">{t('datePicker.loadingCalendar')}</div>}>
              <LazyCalendar
                selected={selected}
                minDate={minDate}
                maxDate={maxDate}
                allowClear={!required}
                onSelect={(day) => {
                  onChange(day ? toIsoDate(day) : '');
                  close();
                }}
              />
            </Suspense>
          </PopoverPanel>
        </>
      )}
    </Popover>
  );

  if (!label) {
    return control;
  }

  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={controlId}
        className="block text-xs/5 font-medium text-[var(--ui-fg-subtle)]"
      >
        {label}
      </label>
      {control}
    </div>
  );
}
