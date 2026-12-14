import { useState } from 'react';
import { Archive, ArchiveRestore, Landmark, Plus } from 'lucide-react';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { TaxAnnexSection } from './tax-annex-section';
import { TaxActionDrawer, type TaxActionKind } from './tax-action-drawer';
import type { TaxOverviewDto } from './tax.api';
import { useTaxMutations, useTaxOverview } from './tax.queries';

const FISCAL_MODE_KEYS: Record<string, ParseKeys<'tax'>> = {
  live: 'page.fiscalModes.live',
  sandbox: 'page.testMode',
  off: 'page.fiscalModes.off',
};

const POSITIVE_TONE = 'text-emerald-700 dark:text-emerald-400';

function TaxSummaryStats({ summary }: { summary: TaxOverviewDto['summary'] }) {
  const { t } = useTranslation('tax');
  const { currencyPrefix } = useLocale();
  const stats = [
    { label: t('page.cards.collected'), value: summary.outputGst, tone: 'text-ui-fg-base' },
    { label: t('page.cards.credit'), value: summary.inputGst, tone: 'text-ui-fg-base' },
    { label: t('page.cards.netPayable'), value: summary.netGstPayable, tone: summary.netGstPayable > 0 ? 'text-amber-700 dark:text-amber-400' : POSITIVE_TONE },
    { label: t('page.cards.whtPayable'), value: summary.whtPayable, tone: summary.whtPayable > 0 ? 'text-rose-600 dark:text-rose-400' : POSITIVE_TONE },
  ];

  return (
    <ContainerSection className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
      {stats.map((stat) => (
        <div key={stat.label} className="min-w-0">
          <p className="text-sm text-ui-fg-subtle">{stat.label}</p>
          <p className={cn('mt-1 font-mono-num text-base font-semibold sm:text-lg', stat.tone)}>{formatDisplayCurrency(stat.value, currencyPrefix)}</p>
        </div>
      ))}
    </ContainerSection>
  );
}

function TaxRatesPanel({ rates }: { rates: TaxOverviewDto['rates'] }) {
  const { t } = useTranslation(['tax', 'common']);
  const { updateRate } = useTaxMutations();

  async function handleToggleRate(id: string, status: string) {
    const next = status === 'active' ? 'inactive' : 'active';

    try {
      await updateRate.mutateAsync({ id, payload: { status: next } });
      toast.success(next === 'active' ? t('page.rateActivated') : t('page.rateArchived'));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <Container>
      <ContainerHeader title={t('page.ratesTitle')} />
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="w-28 min-w-28">{t('common:fields.type')}</TableHeaderCell>
              <TableHeaderCell className="w-32 min-w-32">{t('common:fields.code')}</TableHeaderCell>
              <TableHeaderCell className="min-w-48">{t('common:fields.name')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-28 min-w-28">{t('page.columns.rate')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-28 min-w-28">{t('page.columns.nonFiler')}</TableHeaderCell>
              <TableHeaderCell className="w-32 min-w-32">{t('common:fields.status')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {rates.length === 0 && <TableEmptyRow colSpan={7}>{t('page.emptyRates')}</TableEmptyRow>}
            {rates.map((rate) => {
              const active = rate.status === 'active';

              return (
                <TableRow key={rate.id}>
                  <TableCell><Badge color="zinc">{rate.taxType}</Badge></TableCell>
                  <TableCell className="font-mono-num font-medium text-ui-fg-base">{rate.code}</TableCell>
                  <TableCell className="min-w-48">
                    <div className="w-0 min-w-full truncate text-ui-fg-base" title={rate.name}>{rate.name}</div>
                  </TableCell>
                  <TableCell isNumeric>{rate.ratePct}%</TableCell>
                  <TableCell isNumeric>{rate.additionalRatePct > 0 ? `+${rate.additionalRatePct}%` : '—'}</TableCell>
                  <TableCell><StatusBadge status={rate.status} /></TableCell>
                  <TableActionsCell>
                    <RowActionMenu
                      groups={[[{
                        label: active ? t('page.archive') : t('page.activate'), icon: active ? <Archive /> : <ArchiveRestore />,
                        disabled: updateRate.isPending, onClick: () => void handleToggleRate(rate.id, rate.status),
                      }]]}
                    />
                  </TableActionsCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </Container>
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
          level="h1" title={t('page.title')} subtitle={t('page.subtitle')}
          badge={<Badge color="zinc">{t('page.fbrBadge', { mode: fiscalMode })}</Badge>}
          actions={
            <>
              <Button size="sm" variant="outline" onClick={() => setDrawerKind('wht_remit')}>
                <Landmark className="size-4" /><span>{t('page.payWht')}</span>
              </Button>
              <Button size="sm" onClick={() => setDrawerKind('rate')}>
                <Plus className="size-4" /><span>{t('page.addRate')}</span>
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
