import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { formatCurrency, formatDisplayCurrency } from '../../app/format-currency';
import { Badge } from '../../components/ui/badge';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader } from '../../components/ui/container';
import type { AgingChartBucket } from './dashboard.api';
import { DashboardCardEmpty, DashboardCardLink, DashboardMeter } from './dashboard-card';

export interface DashboardAgingRingProps {
  title: string;
  subtitle: string;
  currencyPrefix: string;
  buckets: AgingChartBucket[];
  total: number;
  onViewReport: () => void;
}

const BUCKET_KEYS: Record<string, ParseKeys<'dashboard'>> = {
  future: 'aging.buckets.future',
  current: 'aging.buckets.current',
  d1_7: 'aging.buckets.d1_7',
  d8_14: 'aging.buckets.d8_14',
  d15_21: 'aging.buckets.d15_21',
  d22_28: 'aging.buckets.d22_28',
  older: 'aging.buckets.older',
  undated: 'aging.buckets.undated',
};

const BUCKET_BAR_CLASSES = [
  'bg-emerald-600 dark:bg-emerald-500',
  'bg-teal-500 dark:bg-teal-400',
  'bg-amber-400 dark:bg-amber-400',
  'bg-amber-500 dark:bg-amber-500',
  'bg-orange-500 dark:bg-orange-400',
  'bg-orange-600 dark:bg-orange-500',
  'bg-rose-600 dark:bg-rose-500',
  'bg-slate-500 dark:bg-slate-400',
];

function barClass(idx: number) {
  return BUCKET_BAR_CLASSES[idx % BUCKET_BAR_CLASSES.length] ?? 'bg-ui-tag-neutral-icon';
}

function shareText(pct: number) {
  if (pct >= 1) {
    return `${Math.round(pct)}%`;
  }

  return pct > 0 ? '<1%' : '—';
}

export function DashboardAgingRing({ title, subtitle, currencyPrefix, buckets, total, onViewReport }: DashboardAgingRingProps) {
  const { t } = useTranslation('dashboard');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const openCount = buckets.reduce((acc, b) => acc + b.count, 0);

  const bucketLabel = (bucket: AgingChartBucket): string => {
    const key = BUCKET_KEYS[bucket.key];

    return key ? t(key) : bucket.label;
  };

  const activeBucket = hoveredIdx !== null ? buckets[hoveredIdx] : null;
  const activePct = activeBucket && total > 0 ? Math.round((activeBucket.amount / total) * 1000) / 10 : null;
  const segments = buckets.flatMap((bucket, idx) => bucket.amount > 0
    ? [{ key: bucket.key, pct: Math.max(2, (bucket.amount / total) * 100), className: barClass(idx), dimmed: hoveredIdx !== null && hoveredIdx !== idx }]
    : []);

  return (
    <Container className="@container flex flex-col">
      <ContainerHeader
        title={title}
        subtitle={subtitle}
        actions={<DashboardCardLink label={t('aging.report')} onClick={onViewReport} />}
      />

      {total <= 0 ? (
        <DashboardCardEmpty
          icon={<CheckCircle2 aria-hidden="true" className="mb-1 size-5 text-ui-tag-green-icon" />}
          title={t('aging.allSettled')}
          description={t('aging.allSettledHint')}
        />
      ) : (
        <div className="flex flex-1 flex-col">
          <div className="px-4 pt-4 sm:px-6">
            <div className="flex h-5 items-center justify-between gap-2">
              <p className="min-w-0 truncate text-sm text-ui-fg-subtle">
                {activeBucket ? bucketLabel(activeBucket) : t('aging.totalOpen')}
              </p>
              <div className="flex shrink-0 items-center gap-1.5">
                {activePct !== null && <Badge className="font-mono-num">{t('aging.sharePct', { pct: activePct })}</Badge>}
                <Badge className="font-mono-num">
                  {activeBucket ? t('aging.docs', { count: activeBucket.count }) : t('aging.openCount', { count: openCount })}
                </Badge>
              </div>
            </div>
            <p className="font-mono-num mt-1 break-words text-xl/7 font-medium text-ui-fg-base">
              {formatDisplayCurrency(activeBucket ? activeBucket.amount : total, currencyPrefix)}
            </p>
            <DashboardMeter className="mt-3" label={title} segments={segments} />
          </div>

          <ul className="flex-1 py-3">
            {buckets.map((bucket, idx) => {
              const pct = total > 0 ? Math.min(100, (bucket.amount / total) * 100) : 0;
              const hasBalance = bucket.amount > 0;

              return (
                <li key={bucket.key}>
                  <button
                    type="button"
                    onClick={onViewReport}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onFocus={() => setHoveredIdx(idx)}
                    onBlur={() => setHoveredIdx(null)}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-3 px-4 py-1.5 text-sm outline-none focus-visible:bg-ui-bg-base-hover sm:px-6',
                      hoveredIdx === idx ? 'bg-ui-bg-base-hover' : 'hover:bg-ui-bg-base-hover'
                    )}
                  >
                    <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-[1.5px]', barClass(idx))} />
                    <span className={cn('w-24 shrink-0 truncate text-start', hasBalance ? 'text-ui-fg-base' : 'text-ui-fg-muted')}>
                      {bucketLabel(bucket)}
                    </span>
                    <span aria-hidden="true" className="h-1 flex-1 overflow-hidden rounded-full bg-ui-tag-neutral-bg">
                      <span className={cn('block h-full rounded-full', barClass(idx))} style={{ width: `${pct}%` }} />
                    </span>
                    <span className="font-mono-num hidden w-9 shrink-0 text-end text-ui-fg-muted @sm:inline">{shareText(pct)}</span>
                    <span className={cn('font-mono-num w-24 shrink-0 text-end', hasBalance ? 'text-ui-fg-base' : 'text-ui-fg-muted')}>
                      <bdi dir="ltr">{formatCurrency(bucket.amount, '')}</bdi>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Container>
  );
}
