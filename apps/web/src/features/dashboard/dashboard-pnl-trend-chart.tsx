import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { Badge } from '../../components/ui/badge';
import { cn } from '../../components/ui/cn';
import type { PnlSeriesPoint } from './dashboard.api';
import { DashboardChartStat } from './dashboard-card';
import {
  computeBarSlotGeometry,
  DashboardChartColumn,
  DashboardChartShell,
  DashboardChartTrend,
  niceChartMax,
  useChartHover,
  type ChartBox,
} from './dashboard-chart-parts';

export interface DashboardPnlTrendChartProps {
  series: PnlSeriesPoint[];
  months?: number;
  currencyPrefix: string;
}

const BOX: ChartBox = { width: 560, height: 200, padLeft: 46, padRight: 14, padTop: 18, chartH: 142 };

export function DashboardPnlTrendChart({ series, months, currencyPrefix }: DashboardPnlTrendChartProps) {
  const { t } = useTranslation('dashboard');
  const { active, badge, hover } = useChartHover(series, months ?? series.length);

  const hasCostData = series.some((pt) => pt.expenses > 0 || pt.netProfit !== 0);
  const maxVal = niceChartMax(Math.max(0, ...series.flatMap((p) => [p.revenue, p.expenses, Math.abs(p.netProfit)])));
  const sum = (pick: (pt: PnlSeriesPoint) => number) => series.reduce((a, b) => a + pick(b), 0);
  const shownRev = active ? active.revenue : sum((pt) => pt.revenue);
  const shownExp = active ? active.expenses : sum((pt) => pt.expenses);
  const shownProfit = active ? active.netProfit : sum((pt) => pt.netProfit);
  const marginPct = shownRev > 0 ? Math.round((shownProfit / shownRev) * 1000) / 10 : 0;
  const { colW, barW, cx } = computeBarSlotGeometry(series.length, BOX);
  const { padTop, chartH } = BOX;
  const barH = (value: number) => (value > 0 ? Math.max(3, (value / maxVal) * chartH) : 0);
  const profitYs = series.map((pt) => padTop + chartH - (Math.max(0, pt.netProfit) / maxVal) * chartH);

  return (
    <DashboardChartShell
      title={t('pnlTrend.title')}
      ariaLabel={t('pnlTrend.ariaLabel')}
      badge={badge}
      actions={hasCostData && (
        <Badge color={shownProfit >= 0 ? 'emerald' : 'rose'} className="font-mono-num">
          {shownRev > 0 ? t('pnlTrend.margin', { pct: marginPct }) : '—'}
        </Badge>
      )}
      statsClass={hasCostData ? 'grid-cols-3' : 'grid-cols-1'}
      box={BOX}
      maxVal={maxVal}
      stats={(
        <>
          <DashboardChartStat label={t('pnlTrend.revenue')} marker="dot" markerClass="bg-emerald-600" value={formatDisplayCurrency(shownRev, currencyPrefix)} />
          {hasCostData && (
            <>
              <DashboardChartStat label={t('pnlTrend.expenses')} marker="dot" markerClass="bg-amber-500" value={formatDisplayCurrency(shownExp, currencyPrefix)} />
              <DashboardChartStat
                label={t('pnlTrend.netProfit')}
                marker="line"
                markerClass="bg-ui-fg-subtle"
                valueClass={shownProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-ui-fg-error'}
                value={formatDisplayCurrency(shownProfit, currencyPrefix)}
              />
            </>
          )}
        </>
      )}
    >
      {series.map((pt, idx) => {
        const x = cx(idx);
        const revH = barH(pt.revenue);
        const expH = hasCostData ? barH(pt.expenses) : 0;
        const isDimmed = hover.hoverIdx !== null && hover.hoverIdx !== idx;

        return (
          <DashboardChartColumn key={pt.month} idx={idx} count={series.length} month={pt.month} label={pt.label} box={BOX} colW={colW} cx={x} hitPad={24} hover={hover}>
            <rect x={hasCostData ? x - barW - 1.5 : x - barW / 2} y={padTop + chartH - revH} width={barW} height={revH} rx="3" className={cn('fill-emerald-600 dark:fill-emerald-500', isDimmed ? 'opacity-35' : 'opacity-95')} />
            {hasCostData && <rect x={x + 1.5} y={padTop + chartH - expH} width={barW} height={expH} rx="3" className={cn('fill-amber-500 dark:fill-amber-400', isDimmed ? 'opacity-35' : 'opacity-85')} />}
          </DashboardChartColumn>
        );
      })}

      {hasCostData && <DashboardChartTrend ys={profitYs} cxOf={cx} hoverIdx={hover.hoverIdx} />}
    </DashboardChartShell>
  );
}
