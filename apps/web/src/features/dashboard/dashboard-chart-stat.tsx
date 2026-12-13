import type { ReactNode } from 'react';
import { cn } from '../../components/ui/cn';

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
