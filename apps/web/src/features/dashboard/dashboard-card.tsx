import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { StatusDot, type BadgeColor } from '../../components/ui/badge';
import { cn } from '../../components/ui/cn';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';

export interface DashboardCardLinkProps {
  label: string;
  onClick: () => void;
}

export function DashboardCardLink({ label, onClick }: DashboardCardLinkProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md text-sm font-medium whitespace-nowrap text-ui-fg-interactive outline-none hover:text-ui-fg-interactive-hover focus-visible:shadow-borders-focus"
    >
      {label}
      <ArrowRight aria-hidden="true" className="size-3.5 rtl:rotate-180" />
    </button>
  );
}

export interface DashboardStatusLinkProps {
  color: BadgeColor;
  onClick: () => void;
  children: ReactNode;
}

export function DashboardStatusLink({ color, onClick, children }: DashboardStatusLinkProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer rounded-md outline-none hover:[&_span]:text-ui-fg-base focus-visible:shadow-borders-focus"
    >
      <StatusDot color={color}>{children}</StatusDot>
    </button>
  );
}

export interface DashboardCardEmptyProps {
  icon?: ReactNode;
  title?: string;
  description: string;
}

export function DashboardCardEmpty({ icon, title, description }: DashboardCardEmptyProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1 px-6 py-10 text-center">
      {icon}
      {title && <p className="text-sm font-medium text-ui-fg-base">{title}</p>}
      <p className="text-sm text-ui-fg-muted">{description}</p>
    </div>
  );
}

export interface DashboardMeterSegment {
  key: string;
  pct: number;
  className: string;
  dimmed?: boolean;
}

export interface DashboardMeterProps {
  segments: DashboardMeterSegment[];
  label?: string;
  className?: string;
}

export function DashboardMeter({ segments, label, className }: DashboardMeterProps) {
  return (
    <div
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('flex h-1 w-full gap-0.5 overflow-hidden rounded-full bg-ui-tag-neutral-bg', className)}
    >
      {segments.map((segment) => (
        <span
          key={segment.key}
          style={{ width: `${segment.pct}%` }}
          className={cn('h-full rounded-full transition-opacity', segment.className, segment.dimmed && 'opacity-25')}
        />
      ))}
    </div>
  );
}

export interface DashboardMaskedMoneyProps {
  value: number | null;
  currencyPrefix: string;
}

export function DashboardMaskedMoney({ value, currencyPrefix }: DashboardMaskedMoneyProps) {
  const { t } = useTranslation('dashboard');

  if (value === null) {
    return <span className="text-sm font-normal text-ui-fg-muted">{t('hiddenForRole')}</span>;
  }

  return <>{formatDisplayCurrency(value, currencyPrefix)}</>;
}

export interface DashboardChartStatProps {
  label: ReactNode;
  value: string;
  marker?: 'dot' | 'line';
  markerClass?: string;
  valueClass?: string;
  ltr?: boolean;
}

export function DashboardChartStat({ label, value, marker, markerClass, valueClass, ltr = true }: DashboardChartStatProps) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-sm text-ui-fg-subtle">
        {marker && (
          <span
            aria-hidden="true"
            className={cn('shrink-0', marker === 'line' ? 'h-0.5 w-3 rounded-full' : 'size-1.5 rounded-[1.5px]', markerClass)}
          />
        )}
        <span className="truncate">{label}</span>
      </p>
      <p className={cn('font-mono-num mt-0.5 break-words text-sm font-medium', valueClass ?? 'text-ui-fg-base')}>
        {ltr ? <bdi dir="ltr">{value}</bdi> : value}
      </p>
    </div>
  );
}
