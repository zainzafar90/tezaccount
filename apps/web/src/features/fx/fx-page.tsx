import { useState, type ReactNode } from 'react';
import { Globe, Plus, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { FxPartyType } from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { useSessionQuery } from '../auth/auth.queries';
import { hasSessionPermission } from '../auth/auth.api';
import { FxPartyDrawer } from './fx-party-drawer';
import { FxActionDrawer, type FxActionKind } from './fx-action-drawer';
import { FxMonthEndDrawer } from './fx-month-end-drawer';
import type { FxOverviewDto } from './fx.api';
import { useFxOverview } from './fx.queries';

function FxTableCard({ title, className, head, children }: { title: string; className: string; head: ReactNode; children: ReactNode }) {
  return (
    <Container className={cn('min-w-0', className)}>
      <ContainerHeader title={title} />
      <TableContainer flush className="rounded-b-lg">
        <Table>
          <TableHead>
            <tr>{head}</tr>
          </TableHead>
          <TableBody>{children}</TableBody>
        </Table>
      </TableContainer>
    </Container>
  );
}

function FxRatesCard({ data }: { data: FxOverviewDto }) {
  const { t } = useTranslation(['fx', 'common']);

  return (
    <FxTableCard
      title={t('page.ratesTitle')} className="lg:col-span-5"
      head={(
        <>
          <TableHeaderCell className="min-w-32">{t('page.pair')}</TableHeaderCell>
          <TableHeaderCell className="w-32">{t('page.effective')}</TableHeaderCell>
          <TableHeaderCell align="end" className="w-32">{t('page.rate')}</TableHeaderCell>
        </>
      )}
    >
      {data.rates.length === 0 && <TableEmptyRow colSpan={3}>{t('page.noRates')}</TableEmptyRow>}
      {data.rates.map((r) => (
        <TableRow key={r.id}>
          <TableCell className="font-mono-num font-medium text-ui-fg-base">{r.currencyCode} / {data.baseCurrency}</TableCell>
          <TableCell className="font-mono-num"><DateText value={r.effectiveDate} /></TableCell>
          <TableCell isNumeric className="text-ui-fg-base">{r.rateToBase.toFixed(4)}</TableCell>
        </TableRow>
      ))}
    </FxTableCard>
  );
}

function FxRevaluationsCard({ data, currencyPrefix }: { data: FxOverviewDto; currencyPrefix: string }) {
  const { t } = useTranslation(['fx', 'common']);

  return (
    <FxTableCard
      title={t('page.revalTitle')} className="lg:col-span-7"
      head={(
        <>
          <TableHeaderCell className="min-w-44">{t('page.voucher')}</TableHeaderCell>
          <TableHeaderCell className="min-w-48">{t('common:fields.account')}</TableHeaderCell>
          <TableHeaderCell align="end" className="w-40">{t('page.foreignBal')}</TableHeaderCell>
          <TableHeaderCell align="end" className="w-32">{t('page.closingRate')}</TableHeaderCell>
          <TableHeaderCell align="end" className="w-40">{t('page.gainLoss')}</TableHeaderCell>
        </>
      )}
    >
      {data.revaluations.length === 0 && <TableEmptyRow colSpan={5}>{t('page.noReval')}</TableEmptyRow>}
      {data.revaluations.map((rev) => {
        const account = `${rev.accountCode} ${rev.accountName}`;
        const gain = rev.gainLoss >= 0;

        return (
          <TableRow key={rev.id}>
            <TableCell>
              <p className="font-mono-num font-medium text-ui-fg-base">{rev.voucherNo}</p>
              {rev.reversalDate && (
                <p className="text-xs text-ui-fg-muted">{t('page.autoReversal')} <DateText value={rev.reversalDate} /></p>
              )}
            </TableCell>
            <TableCell className="max-w-64 truncate" title={account}>{account}</TableCell>
            <TableCell isNumeric className="text-ui-fg-base">{formatDisplayCurrency(rev.foreignBalance, rev.currencyCode)}</TableCell>
            <TableCell isNumeric>{rev.closingRateText ?? rev.closingRate.toFixed(4)}</TableCell>
            <TableCell isNumeric className={cn('font-medium', gain ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
              {gain ? '+' : ''}
              {formatDisplayCurrency(rev.gainLoss, currencyPrefix)}
            </TableCell>
          </TableRow>
        );
      })}
    </FxTableCard>
  );
}

export function FxPage() {
  const [drawerKind, setDrawerKind] = useState<FxActionKind | null>(null);
  const [party, setParty] = useState<FxPartyType>();
  const { data: session } = useSessionQuery();
  const [monthEndOpen, setMonthEndOpen] = useState(false);
  const { t } = useTranslation(['fx', 'common']);
  const { currencyPrefix } = useLocale();
  const query = useFxOverview();

  if (query.isPending && !query.data) {
    return <PageSkeleton variant="table" label={t('page.loading')} />;
  }

  if (query.isError || !query.data) {
    return <QueryErrorState title={t('page.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />;
  }

  const data = query.data;
  const partyVisible = session?.canViewCost !== false && (hasSessionPermission(session, 'fx_revaluation', 'view')
    || (!session?.permissions && session?.actorRole === 'manager'));

  return (
    <div className="space-y-3">
      <Container>
        <ContainerHeader
          level="h1" title={t('page.title')} subtitle={t('page.subtitle', { base: data.baseCurrency })}
          badge={<Badge color="emerald"><Globe className="size-3.5" /> {t('page.badge', { count: data.supportedCurrencyCount })}</Badge>}
          actions={
            <>
              <Button size="sm" variant="outline" onClick={() => setDrawerKind('rate')}>
                <Plus className="size-4" /><span>{t('page.setRate')}</span>
              </Button>
              <Button size="sm" variant="outline" onClick={() => setDrawerKind('revalue')}>
                <RefreshCw className="size-4" /><span>{t('page.runReval')}</span>
              </Button>
              {partyVisible && (
                <>
                  <Button size="sm" variant="outline" onClick={() => setParty('supplier')}>{t('party.supplier')}</Button>
                  <Button size="sm" variant="outline" onClick={() => setParty('customer')}>{t('party.customer')}</Button>
                </>
              )}
              <Button size="sm" variant="primary" onClick={() => setMonthEndOpen(true)}>
                <RefreshCw className="size-4" /><span>{t('party.monthEnd')}</span>
              </Button>
            </>
          }
        />
      </Container>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <FxRatesCard data={data} />
        <FxRevaluationsCard data={data} currencyPrefix={currencyPrefix} />
      </div>

      <FxActionDrawer kind={drawerKind} data={data} onClose={() => setDrawerKind(null)} />
      {monthEndOpen && <FxMonthEndDrawer data={data} onClose={() => setMonthEndOpen(false)} />}
      {party && <FxPartyDrawer partyType={party} today={data.today} onClose={() => setParty(undefined)} />}
    </div>
  );
}
