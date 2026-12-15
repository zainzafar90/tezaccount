import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { cn } from '../../components/ui/cn';
import type { SalesReturnsPoint } from './dashboard.api';
import { DashboardCardLink, DashboardChartStat } from './dashboard-card';
import {
  computeBarSlotGeometry,
  DashboardChartColumn,
  DashboardChartShell,
  niceChartMax,
  useChartHover,
  type ChartBox,
} from './dashboard-chart-parts';

export interface DashboardSalesReturnsChartProps {
  series: SalesReturnsPoint[];
  months?: number;
  currencyPrefix: string;
  onViewInvoices: () => void;
}

const BOX: ChartBox = { width: 560, height: 200, padLeft: 46, padRight: 14, padTop: 18, chartH: 142 };
const BAR = { min: 12, max: 34, ratio: 0.48 };

export function DashboardSalesReturnsChart({ series, months, currencyPrefix, onViewInvoices }: DashboardSalesReturnsChartProps) {
  const { t } = useTranslation('dashboard');
  const { active, badge, hover } = useChartHover(series, months ?? series.length);

  const maxVal = niceChartMax(Math.max(0, ...series.map((p) => Math.max(p.grossSales, p.netSales + p.returns))));
  const sum = (pick: (pt: SalesReturnsPoint) => number) => (active ? pick(active) : series.reduce((a, b) => a + pick(b), 0));
  const shownGross = sum((pt) => pt.grossSales);
  const shownReturns = sum((pt) => pt.returns);
  const returnRatePct = shownGross > 0 ? Math.round((shownReturns / shownGross) * 1000) / 10 : 0;
  const returnTone = shownReturns > 0 ? 'text-ui-fg-error' : undefined;
  const { colW, barW, cx } = computeBarSlotGeometry(series.length, BOX, BAR);
  const { padTop, chartH } = BOX;

  return (
    <DashboardChartShell
      title={t('salesReturns.title')}
      ariaLabel={t('salesReturns.ariaLabel')}
      badge={badge}
      actions={<DashboardCardLink label={t('salesReturns.viewInvoices')} onClick={onViewInvoices} />}
      statsClass="grid-cols-3"
      box={BOX}
      maxVal={maxVal}
      stats={(
        <>
          <DashboardChartStat label={t('salesReturns.netSales')} marker="dot" markerClass="bg-emerald-600" value={formatDisplayCurrency(sum((pt) => pt.netSales), currencyPrefix)} />
          <DashboardChartStat label={t('salesReturns.returns')} marker="dot" markerClass="bg-rose-500" valueClass={returnTone} value={formatDisplayCurrency(shownReturns, currencyPrefix)} />
          <DashboardChartStat
            label={<span className="font-mono-num">{sum((pt) => pt.returnCount)} / {sum((pt) => pt.invoiceCount)}</span>}
            valueClass={returnTone}
            ltr={false}
            value={t('salesReturns.returnRate', { pct: returnRatePct })}
          />
        </>
      )}
    >
      {series.map((pt, idx) => {
        const x = cx(idx);
        const totalH = pt.grossSales > 0 ? Math.max(3, (pt.grossSales / maxVal) * chartH) : 0;
        const netH = totalH > 0 ? (Math.max(0, pt.netSales) / pt.grossSales) * totalH : 0;
        const retH = totalH > 0 ? Math.max(pt.returns > 0 ? 3 : 0, totalH - netH) : 0;
        const dim = hover.hoverIdx !== null && hover.hoverIdx !== idx ? 'opacity-35' : 'opacity-95';

        return (
          <DashboardChartColumn key={pt.month} idx={idx} count={series.length} month={pt.month} label={pt.label} box={BOX} colW={colW} cx={x} hitPad={24} hover={hover}>
            {netH > 0 && <rect x={x - barW / 2} y={padTop + chartH - netH} width={barW} height={netH} rx={retH > 0 ? '2' : '3'} className={cn('fill-emerald-600 dark:fill-emerald-500', dim)} />}
            {retH > 0 && <rect x={x - barW / 2} y={padTop + chartH - netH - retH} width={barW} height={Math.max(0, retH - 1.5)} rx="3" className={cn('fill-rose-500 dark:fill-rose-400', dim)} />}
          </DashboardChartColumn>
        );
      })}
    </DashboardChartShell>
  );
}
