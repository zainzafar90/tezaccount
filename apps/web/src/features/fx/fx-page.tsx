import { useState } from 'react';
import { Globe, Plus, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { QueryErrorState } from '../../components/ui/query-error-state';
import type { FxPartyType } from '@tezaccount/shared';
import { useSessionQuery } from '../auth/auth.queries';
import { hasSessionPermission } from '../auth/auth.api';
import { FxPartyDrawer } from './fx-party-drawer';
import { FxActionDrawer, type FxActionKind } from './fx-action-drawer';
import { FxMonthEndDrawer } from './fx-month-end-drawer';
import { FxRatesCard, FxRevaluationsCard } from './fx-overview-tables';
import { useFxOverview } from './fx.queries';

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
          level="h1"
          title={t('page.title')}
          subtitle={t('page.subtitle', { base: data.baseCurrency })}
          badge={
            <Badge color="emerald">
              <Globe className="size-3.5" /> {t('page.badge', { count: data.supportedCurrencyCount })}
            </Badge>
          }
          actions={
            <>
              <Button size="sm" variant="outline" onClick={() => setDrawerKind('rate')}>
                <Plus className="size-4" />
                <span>{t('page.setRate')}</span>
              </Button>
              <Button size="sm" variant="outline" onClick={() => setDrawerKind('revalue')}>
                <RefreshCw className="size-4" />
                <span>{t('page.runReval')}</span>
              </Button>
              {partyVisible && (
                <>
                  <Button size="sm" variant="outline" onClick={() => setParty('supplier')}>{t('party.supplier')}</Button>
                  <Button size="sm" variant="outline" onClick={() => setParty('customer')}>{t('party.customer')}</Button>
                </>
              )}
              <Button size="sm" variant="primary" onClick={() => setMonthEndOpen(true)}>
                <RefreshCw className="size-4" />
                <span>{t('party.monthEnd')}</span>
              </Button>
            </>
          }
        />
      </Container>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <FxRatesCard data={data} currencyPrefix={currencyPrefix} className="lg:col-span-5" />
        <FxRevaluationsCard data={data} currencyPrefix={currencyPrefix} className="lg:col-span-7" />
      </div>

      <FxActionDrawer kind={drawerKind} data={data} onClose={() => setDrawerKind(null)} />
      {monthEndOpen && <FxMonthEndDrawer data={data} onClose={() => setMonthEndOpen(false)} />}
      {party && <FxPartyDrawer partyType={party} today={data.today} onClose={() => setParty(undefined)} />}
    </div>
  );
}
