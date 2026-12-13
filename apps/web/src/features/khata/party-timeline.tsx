import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { isoYearMonth, monthDateRange } from '../../app/format-date';
import { useLocale } from '../../app/locale-context';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { Input } from '../../components/ui/input';
import { SegmentedButtons } from '../masters/directory-filters';
import { usePartyTimeline } from './khata.queries';
import type { PartyTimelineRow } from './khata.types';

export interface PartyTimelineProps {
  customerId: string;
}

type TimelineFilter = { mode: 'latest' } | { mode: 'month'; ym: string } | { mode: 'all' };
type PresetId = 'latest' | 'this' | 'last' | 'all' | 'custom';

const DEFAULT_TIMELINE_LIMIT = 50;

function presetOf(filter: TimelineFilter, thisMonth: string, lastMonth: string): PresetId {
  if (filter.mode !== 'month') {
    return filter.mode;
  }

  if (filter.ym === thisMonth) {
    return 'this';
  }

  return filter.ym === lastMonth ? 'last' : 'custom';
}

function TimelineRow({ row }: { row: PartyTimelineRow }) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();
  const net = row.debit - row.credit;

  return (
    <li className="flex items-center justify-between gap-4 px-4 py-3 text-sm sm:px-6">
      <div className="min-w-0">
        <p className="font-medium text-ui-fg-base">{row.details}</p>
        {row.notes && <p className="mt-0.5 truncate text-xs text-ui-fg-subtle" title={row.notes}>{row.notes}</p>}
        <p className="font-mono-num text-xs text-ui-fg-muted">
          <DateText value={row.date} /> · <span className="whitespace-nowrap">{row.voucherNo}</span>
        </p>
      </div>
      <div className="shrink-0 text-end">
        <p className={net > 0 ? 'font-mono-num font-medium text-ui-fg-base' : 'font-mono-num font-medium text-emerald-700 dark:text-emerald-400'}>
          {net > 0
            ? `${t('timeline.billed')} ${formatDisplayCurrency(net, currencyPrefix)}`
            : `${t('timeline.received')} ${formatDisplayCurrency(-net, currencyPrefix)}`}
        </p>
        <p className="font-mono-num text-xs text-ui-fg-muted">
          {t('timeline.balance')} {formatDisplayCurrency(row.balance, currencyPrefix)}
        </p>
      </div>
    </li>
  );
}

export function PartyTimeline({ customerId }: PartyTimelineProps) {
  const { t } = useTranslation(['ledger', 'common']);
  const { currencyPrefix } = useLocale();
  const thisMonth = isoYearMonth(0);
  const lastMonth = isoYearMonth(-1);
  const [filter, setFilter] = useState<TimelineFilter>({ mode: 'latest' });

  let queryParams: { fromDate?: string; toDate?: string; limit?: number } | undefined;

  if (filter.mode === 'latest') {
    queryParams = { limit: DEFAULT_TIMELINE_LIMIT };
  } else if (filter.mode === 'month') {
    const range = monthDateRange(filter.ym);

    queryParams = { fromDate: range.from, toDate: range.to };
  }

  const timeline = usePartyTimeline(customerId, queryParams);
  const rows = timeline.data?.rows ?? [];
  const totalCount = timeline.data?.totalCount ?? rows.length;
  const hasMore = Boolean(timeline.data?.hasMore);
  const broughtForward = timeline.data?.broughtForward ?? 0;
  const isMonthFilter = filter.mode === 'month';
  const showBroughtForward = Boolean(timeline.data && (isMonthFilter || hasMore || broughtForward !== 0));
  const countLabel = hasMore ? t('timeline.showingOf', { shown: rows.length, total: totalCount }) : String(rows.length);
  const presets = [
    { id: 'latest' as const, label: t('timeline.latest50') },
    { id: 'this' as const, label: t('timeline.thisMonth') },
    { id: 'last' as const, label: t('timeline.lastMonth') },
    { id: 'all' as const, label: t('timeline.allTime') },
  ];

  function handlePreset(id: PresetId) {
    if (id === 'this' || id === 'last') {
      setFilter({ mode: 'month', ym: id === 'this' ? thisMonth : lastMonth });
    } else if (id === 'latest' || id === 'all') {
      setFilter({ mode: id });
    }
  }

  function handleMonthChange(ym: string) {
    setFilter(ym ? { mode: 'month', ym } : { mode: 'latest' });
  }

  return (
    <Container aria-label={t('timeline.title')}>
      <ContainerHeader title={`${t('timeline.title')} (${countLabel})`} />
      <ContainerSection className="flex flex-wrap items-center gap-2">
        <SegmentedButtons label={t('timeline.title')} value={presetOf(filter, thisMonth, lastMonth)} options={presets} onChange={handlePreset} />
        <div className="w-40 shrink-0">
          <Input
            type="month"
            aria-label={t('timeline.filterByMonth')}
            value={isMonthFilter ? filter.ym : ''}
            onChange={(e) => handleMonthChange(e.target.value)}
          />
        </div>
      </ContainerSection>

      {timeline.isError && (
        <div role="alert" className="flex items-center justify-between gap-2 px-4 py-3 text-sm text-ui-fg-error sm:px-6">
          <span>{t('timeline.loadFailed')}</span>
          <Button size="xs" variant="outline" onClick={() => void timeline.refetch()}>
            {t('common:actions.retry')}
          </Button>
        </div>
      )}

      {!timeline.isError && rows.length === 0 && !showBroughtForward && (
        <p className="px-6 py-10 text-center text-sm text-ui-fg-muted">
          {isMonthFilter ? t('timeline.emptyPeriod') : t('timeline.empty')}
        </p>
      )}

      {!timeline.isError && (rows.length > 0 || showBroughtForward) && (
        <ul className="divide-y divide-ui-border-base">
          {rows.length === 0 && (
            <li className="px-4 py-3 text-sm text-ui-fg-muted sm:px-6">{t('timeline.emptyPeriod')}</li>
          )}
          {rows.map((row) => <TimelineRow key={row.journalId} row={row} />)}
          {showBroughtForward && (
            <li className="flex items-center justify-between gap-3 bg-ui-bg-subtle px-4 py-3 text-sm text-ui-fg-subtle sm:px-6">
              <span className="font-medium">{t('timeline.broughtForward')}</span>
              <span className="font-mono-num font-medium">{formatDisplayCurrency(broughtForward, currencyPrefix)}</span>
            </li>
          )}
        </ul>
      )}
    </Container>
  );
}
