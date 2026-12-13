import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { BranchFilterSelect } from '../../app/branch-filter-select';
import type { NavigateFn } from '../../app/nav-items';
import { StatusDot } from '../../components/ui/badge';
import { DateText } from '../../components/ui/date-text';
import { Select } from '../../components/ui/select';
import type { DashboardOverviewResponse, DashboardPeriod } from './dashboard.api';
import { DashboardStatusLink } from './dashboard-status-link';

type DashboardKey = ParseKeys<'dashboard'>;

const PERIOD_OPTIONS: Array<{ id: DashboardPeriod; labelKey: DashboardKey }> = [
  { id: 'fy', labelKey: 'periods.fy' },
  { id: 'month', labelKey: 'periods.month' },
  { id: 'last_month', labelKey: 'periods.lastMonth' },
  { id: 'week', labelKey: 'periods.week' },
  { id: 'last_week', labelKey: 'periods.lastWeek' },
  { id: 'q1', labelKey: 'periods.q1' },
  { id: 'q2', labelKey: 'periods.q2' },
  { id: 'q3', labelKey: 'periods.q3' },
  { id: 'q4', labelKey: 'periods.q4' },
  { id: 'all', labelKey: 'periods.all' },
];

interface HeaderProps {
  d: DashboardOverviewResponse;
  onNavigate: NavigateFn;
  branchId: string;
  setBranchId: (id: string) => void;
  period: DashboardPeriod;
  onPeriod: (period: string) => void;
}

export function dashboardPeriod(raw: string) {
  return PERIOD_OPTIONS.find((option) => option.id === raw)?.id ?? 'fy';
}

export function DashboardHeader({ d, onNavigate, branchId, setBranchId, period, onPeriod }: HeaderProps) {
  const { t } = useTranslation('dashboard');
  const pendingCheques = (d.kpis.pendingPdcr ?? 0) + (d.kpis.pendingPdcp ?? 0);

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-lg/7 font-medium tracking-[-0.01em] text-[var(--ui-fg-base)]">{d.orgName}</h1>
        <p className="mt-0.5 text-[13px]/5 text-[var(--ui-fg-muted)]">
          {t('overview')} · {t('asOf')} <DateText value={d.today} /> ({d.baseCurrency})
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
        {d.kpis.atRiskLots > 0 && (
          <DashboardStatusLink color="rose" onClick={() => onNavigate('warranty')}>
            {t('warrantyExpiring', { count: d.kpis.atRiskLots })}
          </DashboardStatusLink>
        )}
        {pendingCheques > 0 && (
          <DashboardStatusLink color="amber" onClick={() => onNavigate('banking')}>
            {t('pendingCheques', { count: pendingCheques })}
          </DashboardStatusLink>
        )}
        <StatusDot color={d.kpis.trialBalanceBalanced ? 'emerald' : 'rose'}>
          {d.kpis.trialBalanceBalanced ? t('booksBalanced') : t('checkTrialBalance')}
        </StatusDot>
        <div className="flex flex-wrap items-center gap-2">
          <BranchFilterSelect value={branchId} onChange={setBranchId} className="w-[160px]" />
          <Select
            compact
            ariaLabel={t('periodAria')}
            value={period}
            options={PERIOD_OPTIONS.map((opt) => ({ value: opt.id, label: t(opt.labelKey) }))}
            className="w-[176px]"
            onChange={onPeriod}
          />
        </div>
      </div>
    </div>
  );
}
