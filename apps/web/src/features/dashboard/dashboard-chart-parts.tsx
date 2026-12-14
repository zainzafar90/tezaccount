import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader } from '../../components/ui/container';
import { LOCALE_META } from '../../i18n/locale-meta';

/* SVG units scale down in narrow cards */
const CHART_TEXT = 'text-[10px] @max-sm:text-[18px]';
const NICE_FRACTIONS = [1.2, 1.5, 2, 2.5, 3, 4, 5, 8, 10] as const;

export interface ChartBox {
  width: number;
  height: number;
  padLeft: number;
  padRight: number;
  padTop: number;
  chartH: number;
}

export interface ChartHover {
  hoverIdx: number | null;
  setHoverIdx: (idx: number | null) => void;
  intlTag: string;
}

function formatCompactAxis(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';

  if (abs === 0) {
    return '0';
  }

  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  }

  return abs >= 1_000 ? `${sign}${Math.round(abs / 1_000)}k` : `${sign}${Math.round(abs)}`;
}

export function niceChartMax(rawMax: number): number {
  if (rawMax <= 0) {
    return 1;
  }

  const magnitude = 10 ** Math.floor(Math.log10(rawMax));
  const matched = NICE_FRACTIONS.find((step) => rawMax / magnitude <= step) ?? 10;

  return matched * magnitude;
}

function formatMonthShort(yearMonth: string, intlTag: string, fallback: string): string {
  const [year, month] = yearMonth.split('-').map(Number);

  if (!year || !month) {
    return fallback;
  }

  return new Intl.DateTimeFormat(intlTag, { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function computeBarSlotGeometry(seriesLen: number, box: ChartBox, bar = { min: 9, max: 26, ratio: 0.28 }) {
  const colW = seriesLen > 0 ? (box.width - box.padLeft - box.padRight) / seriesLen : 60;
  const barW = Math.min(bar.max, Math.max(bar.min, colW * bar.ratio));

  return { colW, barW, cx: (idx: number) => box.padLeft + idx * colW + colW / 2 };
}

export function useChartHover<T extends { month: string; label: string }>(series: T[], months: number) {
  const { t } = useTranslation('dashboard');
  const { locale } = useLocale();
  const intlTag = LOCALE_META[locale].intlTag;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const active = hoverIdx !== null ? series[hoverIdx] : null;
  const badge = active ? formatMonthShort(active.month, intlTag, active.label) : t('cashflow.monthsShort', { months });

  return { active, badge, hover: { hoverIdx, setHoverIdx, intlTag } satisfies ChartHover };
}

function ChartGrid({ box, maxVal, steps }: { box: ChartBox; maxVal: number; steps: number[] }) {
  return (
    <>
      {steps.map((step) => {
        const y = box.padTop + box.chartH * (1 - step);
        const showLabel = step === 0 || step === 0.5 || step === 1;

        return (
          <g key={step}>
            <line
              x1={box.padLeft}
              x2={box.width - box.padRight}
              y1={y}
              y2={y}
              strokeDasharray={step === 0 ? undefined : '3 4'}
              className={step === 0 ? 'stroke-ui-border-strong' : 'stroke-ui-border-base'}
            />
            {showLabel && (
              <text x={box.padLeft - 8} y={y + 3} textAnchor="end" className={cn('font-mono-num fill-ui-fg-muted', CHART_TEXT)}>
                {formatCompactAxis(maxVal * step)}
              </text>
            )}
          </g>
        );
      })}
    </>
  );
}

export interface DashboardChartShellProps {
  title: string;
  ariaLabel: string;
  badge: string;
  actions?: ReactNode;
  stats: ReactNode;
  statsClass: string;
  box: ChartBox;
  maxVal: number;
  steps?: number[];
  className?: string;
  children: ReactNode;
}

export function DashboardChartShell({ title, ariaLabel, badge, actions, stats, statsClass, box, maxVal, steps = [0, 0.5, 1], className, children }: DashboardChartShellProps) {
  return (
    <Container className={cn('@container', className)}>
      <ContainerHeader title={title} badge={<Badge className="w-11 justify-center">{badge}</Badge>} actions={actions} />

      <div className={cn('grid gap-3 px-4 py-4 sm:px-6', statsClass)}>{stats}</div>

      <div className="px-4 py-4 sm:px-6">
        <svg viewBox={`0 0 ${box.width} ${box.height}`} className="h-auto w-full" role="img" aria-label={ariaLabel}>
          <ChartGrid box={box} maxVal={maxVal} steps={steps} />
          {children}
        </svg>
      </div>
    </Container>
  );
}

export interface DashboardChartColumnProps {
  idx: number;
  count: number;
  month: string;
  label: string;
  box: ChartBox;
  colW: number;
  cx: number;
  hitPad: number;
  hover: ChartHover;
  children: ReactNode;
}

export function DashboardChartColumn({ idx, count, month, label, box, colW, cx, hitPad, hover, children }: DashboardChartColumnProps) {
  const isHovered = hover.hoverIdx === idx;

  return (
    <g onMouseEnter={() => hover.setHoverIdx(idx)} onMouseLeave={() => hover.setHoverIdx(null)} className="cursor-pointer">
      <rect x={cx - colW / 2} y={box.padTop} width={colW} height={box.chartH + hitPad} className={isHovered ? 'fill-ui-bg-base-hover' : 'fill-transparent'} />
      {children}
      {(count <= 12 || idx % 2 === 0) && (
        <text x={cx} y={box.padTop + box.chartH + 17} textAnchor="middle" className={cn(CHART_TEXT, isHovered ? 'fill-ui-fg-base font-medium' : 'fill-ui-fg-muted')}>
          {formatMonthShort(month, hover.intlTag, label)}
        </text>
      )}
    </g>
  );
}

export interface DashboardChartTrendProps {
  ys: number[];
  cxOf: (idx: number) => number;
  hoverIdx: number | null;
}

export function DashboardChartTrend({ ys, cxOf, hoverIdx }: DashboardChartTrendProps) {
  const points = ys.map((y, idx) => `${cxOf(idx)},${y}`).join(' ');

  return (
    <>
      {ys.length > 1 && (
        <polyline fill="none" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={points} className="pointer-events-none stroke-ui-fg-subtle" />
      )}
      {ys.map((y, idx) => (
        <circle key={idx} cx={cxOf(idx)} cy={y} r={hoverIdx === idx ? 4.5 : 3} strokeWidth="1.5" className="pointer-events-none fill-ui-bg-base stroke-ui-fg-subtle" />
      ))}
    </>
  );
}
