import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader } from '../../components/ui/container';
import { LOCALE_META } from '../../i18n/locale-meta';
import type { SalesReturnsPoint } from './dashboard.api';
import { DashboardCardLink } from './dashboard-card';
import { DashboardChartGrid } from './dashboard-chart-axes';
import { DashboardChartStat } from './dashboard-chart-stat';
import { CHART_TEXT, formatMonthShort, niceChartMax } from './dashboard-chart.helpers';

export interface DashboardSalesReturnsChartProps {
  series: SalesReturnsPoint[];
  months?: number;
  currencyPrefix: string;
  onViewInvoices: () => void;
}

export function DashboardSalesReturnsChart({ series, months, currencyPrefix, onViewInvoices }: DashboardSalesReturnsChartProps) {
  const { t } = useTranslation('dashboard');
  const { locale } = useLocale();
  const intlTag = LOCALE_META[locale].intlTag;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const rawMax = Math.max(0, ...series.map((p) => Math.max(p.grossSales, p.netSales + p.returns)));
  const maxVal = niceChartMax(rawMax);
  const totalGross = series.reduce((a, b) => a + b.grossSales, 0);
  const totalReturns = series.reduce((a, b) => a + b.returns, 0);
  const totalNet = series.reduce((a, b) => a + b.netSales, 0);
  const totalInvoiceCount = series.reduce((a, b) => a + b.invoiceCount, 0);
  const totalReturnCount = series.reduce((a, b) => a + b.returnCount, 0);
  const active = hoverIdx !== null ? series[hoverIdx] : null;
  const shownGross = active ? active.grossSales : totalGross;
  const shownReturns = active ? active.returns : totalReturns;
  const shownNet = active ? active.netSales : totalNet;
  const shownInvCount = active ? active.invoiceCount : totalInvoiceCount;
  const shownRetCount = active ? active.returnCount : totalReturnCount;
  const returnRatePct = shownGross > 0 ? Math.round((shownReturns / shownGross) * 1000) / 10 : 0;
  const returnTone = shownReturns > 0 ? 'text-ui-fg-error' : undefined;

  const width = 560;
  const height = 200;
  const padLeft = 46;
  const padRight = 14;
  const padTop = 18;
  const chartH = 142;
  const colW = series.length > 0 ? (width - padLeft - padRight) / series.length : 60;
  const barW = Math.min(34, Math.max(12, colW * 0.48));

  return (
    <Container className="@container">
      <ContainerHeader
        title={t('salesReturns.title')}
        badge={(
          <Badge className="w-11 justify-center">
            {active ? formatMonthShort(active.month, intlTag, active.label) : t('cashflow.monthsShort', { months: months ?? series.length })}
          </Badge>
        )}
        actions={<DashboardCardLink label={t('salesReturns.viewInvoices')} onClick={onViewInvoices} />}
      />

      <div className="grid grid-cols-3 gap-3 px-4 py-4 sm:px-6">
        <DashboardChartStat label={t('salesReturns.netSales')} marker="dot" markerClass="bg-emerald-600" value={formatDisplayCurrency(shownNet, currencyPrefix)} />
        <DashboardChartStat
          label={t('salesReturns.returns')}
          marker="dot"
          markerClass="bg-rose-500"
          valueClass={returnTone}
          value={formatDisplayCurrency(shownReturns, currencyPrefix)}
        />
        <DashboardChartStat
          label={<span className="font-mono-num">{shownRetCount} / {shownInvCount}</span>}
          valueClass={returnTone}
          ltr={false}
          value={t('salesReturns.returnRate', { pct: returnRatePct })}
        />
      </div>

      <div className="px-4 py-4 sm:px-6">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={t('salesReturns.ariaLabel')}>
          <DashboardChartGrid width={width} padLeft={padLeft} padRight={padRight} padTop={padTop} chartH={chartH} maxVal={maxVal} />

          {series.map((pt, idx) => {
            const cx = padLeft + idx * colW + colW / 2;
            const totalH = pt.grossSales > 0 ? Math.max(3, (pt.grossSales / maxVal) * chartH) : 0;
            const netH = totalH > 0 && pt.grossSales > 0 ? Math.max(0, (Math.max(0, pt.netSales) / pt.grossSales) * totalH) : 0;
            const retH = totalH > 0 ? Math.max(pt.returns > 0 ? 3 : 0, totalH - netH) : 0;
            const isHovered = hoverIdx === idx;
            const isDimmed = hoverIdx !== null && !isHovered;

            return (
              <g key={pt.month} onMouseEnter={() => setHoverIdx(idx)} onMouseLeave={() => setHoverIdx(null)} className="cursor-pointer">
                <rect x={cx - colW / 2} y={padTop} width={colW} height={chartH + 24} className={isHovered ? 'fill-ui-bg-base-hover' : 'fill-transparent'} />
                {netH > 0 && <rect x={cx - barW / 2} y={padTop + chartH - netH} width={barW} height={netH} rx={retH > 0 ? '2' : '3'} className={cn('fill-emerald-600 dark:fill-emerald-500', isDimmed ? 'opacity-35' : 'opacity-95')} />}
                {retH > 0 && <rect x={cx - barW / 2} y={padTop + chartH - netH - retH} width={barW} height={Math.max(0, retH - 1.5)} rx="3" className={cn('fill-rose-500 dark:fill-rose-400', isDimmed ? 'opacity-35' : 'opacity-95')} />}
                {(series.length <= 12 || idx % 2 === 0) && (
                  <text x={cx} y={padTop + chartH + 17} textAnchor="middle" className={cn(CHART_TEXT, isHovered ? 'fill-ui-fg-base font-medium' : 'fill-ui-fg-muted')}>
                    {formatMonthShort(pt.month, intlTag, pt.label)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </Container>
  );
}
