import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader } from '../../components/ui/container';
import { LOCALE_META } from '../../i18n/locale-meta';
import type { PnlSeriesPoint } from './dashboard.api';
import { DashboardChartGrid } from './dashboard-chart-axes';
import { DashboardChartStat } from './dashboard-chart-stat';
import { CHART_TEXT, computeBarSlotGeometry, formatMonthShort, niceChartMax } from './dashboard-chart.helpers';

export interface DashboardPnlTrendChartProps {
  series: PnlSeriesPoint[];
  months?: number;
  currencyPrefix: string;
}

export function DashboardPnlTrendChart({ series, months, currencyPrefix }: DashboardPnlTrendChartProps) {
  const { t } = useTranslation('dashboard');
  const { locale } = useLocale();
  const intlTag = LOCALE_META[locale].intlTag;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const hasCostData = series.some((pt) => pt.expenses > 0 || pt.netProfit !== 0);
  const rawMax = Math.max(0, ...series.flatMap((p) => [p.revenue, p.expenses, Math.abs(p.netProfit)]));
  const maxVal = niceChartMax(rawMax);
  const totalRev = series.reduce((a, b) => a + b.revenue, 0);
  const totalExp = series.reduce((a, b) => a + b.expenses, 0);
  const totalProfit = series.reduce((a, b) => a + b.netProfit, 0);
  const active = hoverIdx !== null ? series[hoverIdx] : null;
  const shownRev = active ? active.revenue : totalRev;
  const shownProfit = active ? active.netProfit : totalProfit;
  const marginPct = shownRev > 0 ? Math.round((shownProfit / shownRev) * 1000) / 10 : 0;

  const width = 560;
  const height = 200;
  const padLeft = 46;
  const padRight = 14;
  const padTop = 18;
  const chartH = 142;
  const { colW, barW } = computeBarSlotGeometry(series.length, width, padLeft, padRight);
  const profitY = (pt: PnlSeriesPoint) => padTop + chartH - (Math.max(0, pt.netProfit) / maxVal) * chartH;
  const profitPoints = series.map((pt, idx) => `${padLeft + idx * colW + colW / 2},${profitY(pt)}`).join(' ');

  return (
    <Container className="@container">
      <ContainerHeader
        title={t('pnlTrend.title')}
        badge={(
          <Badge className="w-11 justify-center">
            {active ? formatMonthShort(active.month, intlTag, active.label) : t('cashflow.monthsShort', { months: months ?? series.length })}
          </Badge>
        )}
        actions={hasCostData && (
          <Badge color={shownProfit >= 0 ? 'emerald' : 'rose'} className="font-mono-num">
            {shownRev > 0 ? t('pnlTrend.margin', { pct: marginPct }) : '—'}
          </Badge>
        )}
      />

      <div className={cn('grid gap-3 px-4 py-4 sm:px-6', hasCostData ? 'grid-cols-3' : 'grid-cols-1')}>
        <DashboardChartStat label={t('pnlTrend.revenue')} marker="dot" markerClass="bg-emerald-600" value={formatDisplayCurrency(shownRev, currencyPrefix)} />
        {hasCostData && (
          <>
            <DashboardChartStat
              label={t('pnlTrend.expenses')}
              marker="dot"
              markerClass="bg-amber-500"
              value={formatDisplayCurrency(active ? active.expenses : totalExp, currencyPrefix)}
            />
            <DashboardChartStat
              label={t('pnlTrend.netProfit')}
              marker="line"
              markerClass="bg-ui-fg-subtle"
              valueClass={shownProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-ui-fg-error'}
              value={formatDisplayCurrency(shownProfit, currencyPrefix)}
            />
          </>
        )}
      </div>

      <div className="px-4 py-4 sm:px-6">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={t('pnlTrend.ariaLabel')}>
          <DashboardChartGrid width={width} padLeft={padLeft} padRight={padRight} padTop={padTop} chartH={chartH} maxVal={maxVal} />

          {series.map((pt, idx) => {
            const cx = padLeft + idx * colW + colW / 2;
            const revH = pt.revenue > 0 ? Math.max(3, (pt.revenue / maxVal) * chartH) : 0;
            const expH = hasCostData && pt.expenses > 0 ? Math.max(3, (pt.expenses / maxVal) * chartH) : 0;
            const isHovered = hoverIdx === idx;
            const isDimmed = hoverIdx !== null && !isHovered;

            return (
              <g key={pt.month} onMouseEnter={() => setHoverIdx(idx)} onMouseLeave={() => setHoverIdx(null)} className="cursor-pointer">
                <rect x={cx - colW / 2} y={padTop} width={colW} height={chartH + 24} className={isHovered ? 'fill-ui-bg-base-hover' : 'fill-transparent'} />
                <rect x={hasCostData ? cx - barW - 1.5 : cx - barW / 2} y={padTop + chartH - revH} width={barW} height={revH} rx="3" className={cn('fill-emerald-600 dark:fill-emerald-500', isDimmed ? 'opacity-35' : 'opacity-95')} />
                {hasCostData && <rect x={cx + 1.5} y={padTop + chartH - expH} width={barW} height={expH} rx="3" className={cn('fill-amber-500 dark:fill-amber-400', isDimmed ? 'opacity-35' : 'opacity-85')} />}
                {(series.length <= 12 || idx % 2 === 0) && (
                  <text x={cx} y={padTop + chartH + 17} textAnchor="middle" className={cn(CHART_TEXT, isHovered ? 'fill-ui-fg-base font-medium' : 'fill-ui-fg-muted')}>
                    {formatMonthShort(pt.month, intlTag, pt.label)}
                  </text>
                )}
              </g>
            );
          })}

          {hasCostData && series.length > 1 && (
            <polyline fill="none" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={profitPoints} className="pointer-events-none stroke-ui-fg-subtle" />
          )}
          {hasCostData && series.map((pt, idx) => (
            <circle
              key={`${pt.month}-profit`}
              cx={padLeft + idx * colW + colW / 2}
              cy={profitY(pt)}
              r={hoverIdx === idx ? 4.5 : 3}
              strokeWidth="1.5"
              className="pointer-events-none fill-ui-bg-base stroke-ui-fg-subtle"
            />
          ))}
        </svg>
      </div>
    </Container>
  );
}
