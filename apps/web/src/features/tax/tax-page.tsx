import { useState } from 'react';
import { Landmark, Plus } from 'lucide-react';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { TaxAnnexSection } from './tax-annex-section';
import { TaxActionDrawer, type TaxActionKind } from './tax-action-drawer';
import { TaxRatesPanel } from './tax-rates-panel';
import type { TaxOverviewDto } from './tax.api';
import { useTaxOverview } from './tax.queries';

const FISCAL_MODE_KEYS: Record<string, ParseKeys<'tax'>> = {
  live: 'page.fiscalModes.live',
  sandbox: 'page.testMode',
  off: 'page.fiscalModes.off',
};

const POSITIVE_TONE = 'text-emerald-700 dark:text-emerald-400';

function payableTone(value: number, dueTone: string): string {
  return value > 0 ? dueTone : POSITIVE_TONE;
}

function TaxSummaryStats({ summary }: { summary: TaxOverviewDto['summary'] }) {
  const { t } = useTranslation('tax');
  const { currencyPrefix } = useLocale();
  const stats = [
    { label: t('page.cards.collected'), value: summary.outputGst, tone: 'text-ui-fg-base' },
    { label: t('page.cards.credit'), value: summary.inputGst, tone: 'text-ui-fg-base' },
    { label: t('page.cards.netPayable'), value: summary.netGstPayable, tone: payableTone(summary.netGstPayable, 'text-amber-700 dark:text-amber-400') },
    { label: t('page.cards.whtPayable'), value: summary.whtPayable, tone: payableTone(summary.whtPayable, 'text-rose-600 dark:text-rose-400') },
  ];

  return (
    <ContainerSection className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
      {stats.map((stat) => (
        <div key={stat.label} className="min-w-0">
          <p className="text-sm text-ui-fg-subtle">{stat.label}</p>
          <p className={cn('mt-1 font-mono-num text-base font-semibold sm:text-lg', stat.tone)}>
            {formatDisplayCurrency(stat.value, currencyPrefix)}
          </p>
        </div>
      ))}
    </ContainerSection>
  );
}

export function TaxPage() {
  const [drawerKind, setDrawerKind] = useState<TaxActionKind | null>(null);
  const { t } = useTranslation('tax');
  const taxQuery = useTaxOverview();

  if (taxQuery.isPending && !taxQuery.data) {
    return <PageSkeleton variant="table" label={t('page.loading')} />;
  }

  if (taxQuery.isError || !taxQuery.data) {
    return <QueryErrorState title={t('page.loadFailed')} error={taxQuery.error} onRetry={() => void taxQuery.refetch()} />;
  }

  const data = taxQuery.data;
  const fiscalMode = t(FISCAL_MODE_KEYS[data.organization.fiscalMode] ?? 'page.fiscalModes.unknown');

  return (
    <div className="space-y-3">
      <Container>
        <ContainerHeader
          level="h1"
          title={t('page.title')}
          subtitle={t('page.subtitle')}
          badge={<Badge color="zinc">{t('page.fbrBadge', { mode: fiscalMode })}</Badge>}
          actions={
            <>
              <Button size="sm" variant="outline" onClick={() => setDrawerKind('wht_remit')}>
                <Landmark className="size-4" />
                <span>{t('page.payWht')}</span>
              </Button>
              <Button size="sm" onClick={() => setDrawerKind('rate')}>
                <Plus className="size-4" />
                <span>{t('page.addRate')}</span>
              </Button>
            </>
          }
        />
        <TaxSummaryStats summary={data.summary} />
      </Container>

      <TaxRatesPanel rates={data.rates} />

      <TaxAnnexSection isRegistered={Boolean(data.organization.ntn || data.organization.stn)} />

      <TaxActionDrawer kind={drawerKind} data={data} onClose={() => setDrawerKind(null)} />
    </div>
  );
}
