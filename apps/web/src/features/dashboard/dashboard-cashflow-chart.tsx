import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { cn } from '../../components/ui/cn';
import type { CashFlowPoint } from './dashboard.api';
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

export interface DashboardCashflowChartProps {
  series: CashFlowPoint[];
  months: number;
  currencyPrefix: string;
  onChangeMonths: (months: number) => void;
}

const BOX: ChartBox = { width: 640, height: 212, padLeft: 46, padRight: 14, padTop: 18, chartH: 152 };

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
  const { active, badge, hover } = useChartHover(series, months);

  const maxVal = niceChartMax(Math.max(0, ...series.flatMap((p) => [p.cashIn, p.cashOut, Math.abs(p.net)])));
  const totalIn = series.reduce((a, b) => a + b.cashIn, 0);
  const totalOut = series.reduce((a, b) => a + b.cashOut, 0);
  const shownNet = active ? active.net : totalIn - totalOut;
  const { colW, barW, cx } = computeBarSlotGeometry(series.length, BOX);
  const { padTop, chartH } = BOX;
  const barH = (value: number) => (value > 0 ? Math.max(3, (value / maxVal) * chartH) : 0);
  const netYs = series.map((pt) => padTop + chartH - (Math.max(0, pt.net) / maxVal) * chartH);

  return (
    <DashboardChartShell
      className="min-w-0"
      title={t('cashflow.title')}
      ariaLabel={t('cashflow.ariaLabel')}
      badge={badge}
      actions={<MonthToggle months={months} onChange={onChangeMonths} />}
      statsClass="grid-cols-3"
      box={BOX}
      maxVal={maxVal}
      steps={[0, 0.25, 0.5, 0.75, 1]}
      stats={(
        <>
          <DashboardChartStat label={t('cashflow.in')} marker="dot" markerClass="bg-emerald-600" value={formatDisplayCurrency(active ? active.cashIn : totalIn, currencyPrefix)} />
          <DashboardChartStat label={t('cashflow.out')} marker="dot" markerClass="bg-rose-500" value={formatDisplayCurrency(active ? active.cashOut : totalOut, currencyPrefix)} />
          <DashboardChartStat
            label={t('cashflow.net')}
            marker="line"
            markerClass="bg-ui-fg-subtle"
            valueClass={shownNet >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-ui-fg-error'}
            value={formatDisplayCurrency(shownNet, currencyPrefix)}
          />
        </>
      )}
    >
      {series.map((pt, idx) => {
        const x = cx(idx);
        const inH = barH(pt.cashIn);
        const outH = barH(pt.cashOut);
        const isHovered = hover.hoverIdx === idx;
        const isDimmed = hover.hoverIdx !== null && !isHovered;

        return (
          <DashboardChartColumn key={pt.month} idx={idx} count={series.length} month={pt.month} label={pt.label} box={BOX} colW={colW} cx={x} hitPad={26} hover={hover}>
            {isHovered && <line x1={x} x2={x} y1={padTop} y2={padTop + chartH} strokeDasharray="2 3" className="stroke-ui-border-strong" />}
            <rect x={x - barW - 2} y={padTop + chartH - inH} width={barW} height={inH} rx="3" className={cn('fill-emerald-600 dark:fill-emerald-500', isDimmed ? 'opacity-40' : 'opacity-95')} />
            <rect x={x + 2} y={padTop + chartH - outH} width={barW} height={outH} rx="3" className={cn('fill-rose-500 dark:fill-rose-400', isDimmed ? 'opacity-35' : 'opacity-90')} />
          </DashboardChartColumn>
        );
      })}

      <DashboardChartTrend ys={netYs} cxOf={cx} hoverIdx={hover.hoverIdx} />
    </DashboardChartShell>
  );
}
