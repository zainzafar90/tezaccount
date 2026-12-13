import { useState } from 'react';
import { Briefcase, Plus, Repeat } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { toast } from 'sonner';
import { ActionMenu } from '../../components/ui/action-menu';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { RecurringDrawer } from './recurring-drawer';
import { useUrlParam } from '../../app/url-state';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { RecurringEntries } from './recurring-entries';
import { SalespersonsTable } from './salespersons-table';
import { WorkforceTabs, WORKFORCE_TAB_KEYS } from './workforce-tabs';
import { WorkforceDrawer, type WorkforceDrawerKind } from './workforce-drawer';
import { useRecurringOverview, useWorkforceOverview, useWorkforceRecurringMutations } from './workforce-recurring.queries';
import { WorkforceTargetsPanel } from './workforce-targets-panel';
import { apiErrorMessage } from '../../app/api-error-message';
import { CommissionPayoutsCard } from './commission-payouts-card';

export type WorkforceTab = 'employees' | 'targets' | 'recurring';

export interface WorkforceRecurringPageProps {
  initialTab?: WorkforceTab;
  actionSeq?: number;
}

type WorkforceKey = ParseKeys<'workforce'>;

const TAB_TITLES: Record<WorkforceTab, WorkforceKey> = {
  employees: 'tabs.employees',
  targets: 'tabs.targets',
  recurring: 'tabs.recurring',
};
const PRIMARY_LABELS: Record<WorkforceTab, WorkforceKey> = {
  employees: 'primary.employees',
  targets: 'primary.targets',
  recurring: 'primary.recurring',
};

export function WorkforceRecurringPage({ initialTab = 'employees' }: WorkforceRecurringPageProps) {
  const { t } = useTranslation(['workforce', 'common']);
  const { data: session } = useSessionQuery();
  const [selected, setTab] = useUrlParam('staffTab', initialTab);
  const [wfKind, setWfKind] = useState<WorkforceDrawerKind | null>(null);
  const [recurOpen, setRecurOpen] = useState(false);
  const allowed = (resource: string, action = 'view') => hasSessionPermission(session, resource, action);
  const show = {
    employees: allowed('employees'),
    targets: allowed('sales_targets') || allowed('commissions'),
    recurring: !session?.organization?.isolatedDemo && (allowed('recurring_templates') || allowed('missed_recurrence')),
  };
  const tabs = WORKFORCE_TAB_KEYS.filter(key => show[key]);
  const tab = tabs.find(key => key === selected) ?? tabs[0] ?? initialTab;
  const wfQuery = useWorkforceOverview(show.employees || show.targets);
  const recQuery = useRecurringOverview(show.recurring);
  const { payCommission } = useWorkforceRecurringMutations();
  const wf = wfQuery.data;
  const rec = recQuery.data;
  const active = tab === 'recurring' ? recQuery : wfQuery;
  const create = {
    employees: show.employees && allowed('employees', 'add'),
    targets: show.targets && allowed('sales_targets', 'add'),
    recurring: allowed('recurring_templates') && allowed('recurring_templates', 'add'),
  };

  if (session && !tabs.length) {
    return <p role="status" className="p-4 text-sm text-ui-fg-muted">{t('noAccess')}</p>;
  }

  if (active.isError) {
    return <QueryErrorState title={t('loadFailed')} error={active.error} onRetry={() => void active.refetch()} />;
  }

  if (!active.data) {
    return <PageSkeleton variant="table" label={t('loading')} />;
  }

  async function handlePayCommission(id: string) {
    if (!wf) {
      return;
    }

    try {
      const res = await payCommission.mutateAsync({ id, body: { paidDate: wf.today } });

      toast.success(t('toast.commissionPaid', { voucherNo: res.payout.voucherNo }));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  function handlePrimaryAction() {
    if (tab === 'employees') {
      setWfKind('employee');
    } else if (tab === 'targets') {
      setWfKind('target');
    } else {
      setRecurOpen(true);
    }
  }

  const summary = [
    wf && show.employees && t('summary.employees', { count: wf.employees.length }),
    wf && show.targets && t('summary.targets', { count: wf.targets.length }),
    rec && allowed('missed_recurrence') && t('summary.dueSchedules', { count: rec.missedCount, suffix: rec.moreDue ? '+' : '' }),
  ].filter(Boolean);
  const items = [];

  if (wf && create.employees) {
    items.push({ label: t('menu.addEmployee'), icon: <Plus className="size-3.5" />, onClick: () => setWfKind('employee') });
  }

  if (wf && create.targets) {
    items.push({ label: t('menu.setTarget'), icon: <Briefcase className="size-3.5" />, onClick: () => setWfKind('target') });
  }

  if (wf && show.targets && allowed('commissions', 'add')) {
    items.push({ label: t('menu.accrueCommission'), icon: <Briefcase className="size-3.5" />, onClick: () => setWfKind('accrue') });
  }

  if (rec && create.recurring) {
    items.push({ label: t('menu.newSchedule'), icon: <Repeat className="size-3.5" />, onClick: () => setRecurOpen(true) });
  }

  return (
    <div className="space-y-3">
      <Container>
        <ContainerHeader
          level="h1"
          title={t(TAB_TITLES[tab])}
          subtitle={summary.join(' · ')}
          actions={(
            <>
              {items.length > 0 && <ActionMenu label={t('menu.more')} items={items} />}
              {create[tab] && (
                <Button size="sm" variant="primary" onClick={handlePrimaryAction}>
                  <Plus className="size-3.5" /> {t(PRIMARY_LABELS[tab])}
                </Button>
              )}
            </>
          )}
        />
        <ContainerSection>
          <WorkforceTabs
            tabs={tabs} active={tab}
            labels={{ employees: t('tabNav.employees'), targets: t('tabNav.targets'), recurring: t('tabNav.recurring') }}
            onChange={setTab}
          />
        </ContainerSection>
        {tab === 'employees' && wf && show.employees && <SalespersonsTable employees={wf.employees} />}
        {tab === 'targets' && wf && show.targets && <WorkforceTargetsPanel targets={wf.targets} />}
        {tab === 'recurring' && rec && show.recurring && (
          <RecurringEntries data={rec} refreshing={recQuery.isFetching} onRefresh={() => void recQuery.refetch()} />
        )}
      </Container>
      {tab === 'targets' && wf && show.targets && wf.payouts.length > 0 && (
        <CommissionPayoutsCard payouts={wf.payouts} onPayCommission={(id) => void handlePayCommission(id)} />
      )}
      {wf && <WorkforceDrawer kind={wfKind} data={wf} onClose={() => setWfKind(null)} />}
      {rec && create.recurring && <RecurringDrawer isOpen={recurOpen} data={rec} onClose={() => setRecurOpen(false)} />}
    </div>
  );
}
