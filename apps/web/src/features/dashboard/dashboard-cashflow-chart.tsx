import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader } from '../../components/ui/container';
import { LOCALE_META } from '../../i18n/locale-meta';
import type { CashFlowPoint } from './dashboard.api';
import { DashboardChartGrid } from './dashboard-chart-axes';
import { DashboardChartStat } from './dashboard-chart-stat';
import { CHART_TEXT, computeBarSlotGeometry, formatMonthShort, niceChartMax } from './dashboard-chart.helpers';

export interface DashboardCashflowChartProps {
  series: CashFlowPoint[];
  months: number;
  currencyPrefix: string;
  onChangeMonths: (months: number) => void;
}

const MONTH_CHOICES = [3, 6, 12, 18, 24] as const;

function MonthToggle({ months, onChange }: { months: number; onChange: (months: number) => void }) {
  const { t } = useTranslation('dashboard');

  return (
    <div className="inline-flex shrink-0 gap-0.5 rounded-md bg-ui-bg-subtle p-0.5 shadow-borders-base">
      {MONTH_CHOICES.map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={months === m}
          onClick={() => onChange(m)}
          className={cn(
            'font-mono-num cursor-pointer rounded-[4px] px-2 py-0.5 text-sm font-medium outline-none focus-visible:shadow-borders-focus',
            months === m ? 'bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest' : 'text-ui-fg-muted hover:text-ui-fg-base'
          )}
        >
          {t('cashflow.monthsShort', { months: m })}
        </button>
      ))}
    </div>
  );
}

export function DashboardCashflowChart({ series, months, currencyPrefix, onChangeMonths }: DashboardCashflowChartProps) {
  const { t } = useTranslation('dashboard');
  const { locale } = useLocale();
  const intlTag = LOCALE_META[locale].intlTag;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const rawMax = Math.max(0, ...series.flatMap((p) => [p.cashIn, p.cashOut, Math.abs(p.net)]));
  const maxVal = niceChartMax(rawMax);
  const totalIn = series.reduce((a, b) => a + b.cashIn, 0);
  const totalOut = series.reduce((a, b) => a + b.cashOut, 0);
  const totalNet = totalIn - totalOut;
  const active = hoverIdx !== null ? series[hoverIdx] : null;
  const shownNet = active ? active.net : totalNet;

  const width = 640;
  const height = 212;
  const padLeft = 46;
  const padRight = 14;
  const padTop = 18;
  const chartH = 152;
  const { colW, barW } = computeBarSlotGeometry(series.length, width, padLeft, padRight);
  const netY = (pt: CashFlowPoint) => padTop + chartH - (Math.max(0, pt.net) / maxVal) * chartH;
  const netPoints = series.map((pt, idx) => `${padLeft + idx * colW + colW / 2},${netY(pt)}`).join(' ');

  return (
    <Container className="@container min-w-0">
      <ContainerHeader
        title={t('cashflow.title')}
        badge={(
          <Badge className="w-11 justify-center">
            {active ? formatMonthShort(active.month, intlTag, active.label) : t('cashflow.monthsShort', { months })}
          </Badge>
        )}
        actions={<MonthToggle months={months} onChange={onChangeMonths} />}
      />

      <div className="grid grid-cols-3 gap-3 px-4 py-4 sm:px-6">
        <DashboardChartStat
          label={t('cashflow.in')}
          marker="dot"
          markerClass="bg-emerald-600"
          value={formatDisplayCurrency(active ? active.cashIn : totalIn, currencyPrefix)}
        />
        <DashboardChartStat
          label={t('cashflow.out')}
          marker="dot"
          markerClass="bg-rose-500"
          value={formatDisplayCurrency(active ? active.cashOut : totalOut, currencyPrefix)}
        />
        <DashboardChartStat
          label={t('cashflow.net')}
          marker="line"
          markerClass="bg-ui-fg-subtle"
          valueClass={shownNet >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-ui-fg-error'}
          value={formatDisplayCurrency(shownNet, currencyPrefix)}
        />
      </div>

      <div className="px-4 py-4 sm:px-6">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={t('cashflow.ariaLabel')}>
          <DashboardChartGrid width={width} padLeft={padLeft} padRight={padRight} padTop={padTop} chartH={chartH} maxVal={maxVal} steps={[0, 0.25, 0.5, 0.75, 1]} />

          {series.map((pt, idx) => {
            const cx = padLeft + idx * colW + colW / 2;
            const inH = pt.cashIn > 0 ? Math.max(3, (pt.cashIn / maxVal) * chartH) : 0;
            const outH = pt.cashOut > 0 ? Math.max(3, (pt.cashOut / maxVal) * chartH) : 0;
            const isHovered = hoverIdx === idx;
            const isDimmed = hoverIdx !== null && !isHovered;

            return (
              <g key={pt.month} onMouseEnter={() => setHoverIdx(idx)} onMouseLeave={() => setHoverIdx(null)} className="cursor-pointer">
                <rect x={cx - colW / 2} y={padTop} width={colW} height={chartH + 26} className={isHovered ? 'fill-ui-bg-base-hover' : 'fill-transparent'} />
                {isHovered && <line x1={cx} x2={cx} y1={padTop} y2={padTop + chartH} strokeDasharray="2 3" className="stroke-ui-border-strong" />}
                <rect x={cx - barW - 2} y={padTop + chartH - inH} width={barW} height={inH} rx="3" className={cn('fill-emerald-600 dark:fill-emerald-500', isDimmed ? 'opacity-40' : 'opacity-95')} />
                <rect x={cx + 2} y={padTop + chartH - outH} width={barW} height={outH} rx="3" className={cn('fill-rose-500 dark:fill-rose-400', isDimmed ? 'opacity-35' : 'opacity-90')} />
                {(series.length <= 12 || idx % 2 === 0) && (
                  <text x={cx} y={padTop + chartH + 17} textAnchor="middle" className={cn(CHART_TEXT, isHovered ? 'fill-ui-fg-base font-medium' : 'fill-ui-fg-muted')}>
                    {formatMonthShort(pt.month, intlTag, pt.label)}
                  </text>
                )}
              </g>
            );
          })}

          {series.length > 1 && (
            <polyline fill="none" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={netPoints} className="pointer-events-none stroke-ui-fg-subtle" />
          )}
          {series.map((pt, idx) => (
            <circle
              key={`${pt.month}-net`}
              cx={padLeft + idx * colW + colW / 2}
              cy={netY(pt)}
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
