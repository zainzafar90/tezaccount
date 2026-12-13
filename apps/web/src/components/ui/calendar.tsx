import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DayPicker } from 'react-day-picker';
import { useLocale } from '../../app/locale-context';
import { LOCALE_META } from '../../i18n';
import { todayPktIsoDate } from '../../app/format-date';
import { buildCalendarLabels } from './calendar-labels';
import { cn } from './cn';
import { buildMonthOptions, buildYearOptions, parseIsoDate, toIsoDate } from './date-picker-utils';
import { Select } from './select';

export interface CalendarProps {
  selected?: Date;
  minDate?: Date;
  maxDate?: Date;
  onSelect: (date: Date | undefined) => void;
  allowClear?: boolean;
  className?: string;
}

export function Calendar({
  selected,
  minDate,
  maxDate,
  onSelect,
  allowClear = false,
  className,
}: CalendarProps) {
  const { t } = useTranslation(['ui', 'common']);
  const { locale } = useLocale();
  const { intlTag, htmlLang } = LOCALE_META[locale];
  const labels = useMemo(() => buildCalendarLabels(t, intlTag), [t, intlTag]);
  const monthOptions = useMemo(() => buildMonthOptions(intlTag), [intlTag]);
  const todayDate = useMemo(() => parseIsoDate(todayPktIsoDate()) ?? new Date(), []);
  const [month, setMonth] = useState<Date>(() => selected ?? todayDate);
  const activeYear = month.getFullYear();
  const activeMonth = month.getMonth();
  const yearOptions = useMemo(() => buildYearOptions(activeYear), [activeYear]);
  const disabledMatchers = useMemo(() => {
    const out: Array<{ before: Date } | { after: Date }> = [];

    if (minDate) {
      out.push({ before: minDate });
    }

    if (maxDate) {
      out.push({ after: maxDate });
    }

    return out.length > 0 ? out : undefined;
  }, [minDate, maxDate]);
  const todayDisabled = Boolean(
    (minDate && toIsoDate(todayDate) < toIsoDate(minDate)) || (maxDate && toIsoDate(todayDate) > toIsoDate(maxDate))
  );

  function stepMonth(delta: number) {
    setMonth(new Date(activeYear, activeMonth + delta, 1, 12, 0, 0, 0));
  }

  return (
    <div className={cn('w-[276px] select-none p-3', className)}>
      <div className="mb-3 flex items-center justify-between gap-1.5">
        <button
          type="button"
          aria-label={t('calendar.previousMonth')}
          onClick={() => stepMonth(-1)}
          className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-ui-border-base bg-ui-bg-base text-ui-fg-subtle transition-colors hover:bg-ui-bg-base-hover hover:text-ui-fg-base"
        >
          <ChevronLeft className="size-3.5 rtl:rotate-180" />
        </button>

        <div className="flex min-w-0 flex-1 items-center gap-1">
          <Select
            compact
            inline
            ariaLabel={t('calendar.monthLabel')}
            value={String(activeMonth)}
            options={monthOptions}
            className="min-w-0 flex-1"
            onChange={(next) => setMonth(new Date(activeYear, Number(next), 1, 12, 0, 0, 0))}
          />
          <Select
            compact
            inline
            ariaLabel={t('calendar.yearLabel')}
            value={String(activeYear)}
            options={yearOptions}
            className="w-[76px] shrink-0"
            onChange={(next) => setMonth(new Date(Number(next), activeMonth, 1, 12, 0, 0, 0))}
          />
        </div>

        <button
          type="button"
          aria-label={t('calendar.nextMonth')}
          onClick={() => stepMonth(1)}
          className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-ui-border-base bg-ui-bg-base text-ui-fg-subtle transition-colors hover:bg-ui-bg-base-hover hover:text-ui-fg-base"
        >
          <ChevronRight className="size-3.5 rtl:rotate-180" />
        </button>
      </div>

      <DayPicker
        mode="single"
        selected={selected}
        month={month}
        today={todayDate}
        disabled={disabledMatchers}
        showOutsideDays
        dir="ltr"
        lang={htmlLang}
        labels={labels}
        formatters={{
          formatWeekdayName: (day) => new Intl.DateTimeFormat(intlTag, { weekday: 'short' }).format(day),
        }}
        hideNavigation
        onMonthChange={setMonth}
        onSelect={(day) => {
          if (day) {
            onSelect(day);
          }
        }}
        classNames={{
          root: 'w-full',
          months: 'w-full',
          month: 'w-full',
          month_caption: 'hidden',
          nav: 'hidden',
          month_grid: 'w-full border-collapse',
          weekdays: 'grid grid-cols-7 mb-1',
          weekday: 'flex h-7 items-center justify-center text-[11px] font-medium text-ui-fg-muted',
          weeks: 'flex flex-col gap-0.5',
          week: 'grid grid-cols-7',
          day: 'flex items-center justify-center p-0',
          day_button:
            'font-mono-num inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-xs font-medium text-ui-fg-base transition-colors hover:bg-ui-bg-base-hover focus:outline-none focus-visible:shadow-borders-focus',
          today:
            '[&>button]:bg-ui-tag-green-bg [&>button]:font-semibold [&>button]:text-ui-tag-green-text [&>button]:ring-1 [&>button]:ring-inset [&>button]:ring-ui-tag-green-border',
          selected:
            '[&>button]:!bg-ui-button-inverted [&>button]:!text-ui-fg-on-inverted [&>button]:!ring-0 [&>button]:hover:!bg-ui-button-inverted-hover',
          outside: '[&>button]:text-ui-fg-muted [&>button]:opacity-45',
          disabled: '[&>button]:pointer-events-none [&>button]:opacity-30',
        }}
      />

      <div className="mt-2.5 flex items-center justify-between border-t border-ui-border-base pt-2">
        <button
          type="button"
          disabled={todayDisabled}
          onClick={() => {
            setMonth(todayDate);
            onSelect(todayDate);
          }}
          className="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-ui-fg-interactive transition-colors hover:bg-ui-bg-base-hover disabled:cursor-not-allowed disabled:opacity-40"
        >
          {t('calendar.today', { day: toIsoDate(todayDate).slice(8, 10), month: toIsoDate(todayDate).slice(5, 7) })}
        </button>
        {allowClear && selected && (
          <button
            type="button"
            onClick={() => onSelect(undefined)}
            className="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-ui-fg-muted transition-colors hover:bg-ui-bg-base-hover hover:text-ui-fg-base"
          >
            {t('common:actions.clear')}
          </button>
        )}
      </div>
    </div>
  );
}
