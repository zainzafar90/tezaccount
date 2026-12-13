import { useTranslation } from 'react-i18next';
import type { AppSection } from '../../app/nav-items';
import { useIsolatedDemo } from '../../app/review-mode';
import { StatusDot } from '../../components/ui/badge';
import type { DashboardOverviewResponse } from './dashboard.api';
import { DashboardStatusLink } from './dashboard-status-link';

export interface DashboardAttentionRowProps {
  kpis: DashboardOverviewResponse['kpis'];
  offlineCount: number;
  onOpen: (section: AppSection) => void;
}

export function DashboardAttentionRow({ kpis, offlineCount, onOpen }: DashboardAttentionRowProps) {
  const { t } = useTranslation('dashboard');
  const demo = useIsolatedDemo();
  const items: Array<{ key: string; count: number; text: string; section: AppSection }> = [
    { key: 'overdue', count: kpis.overdueCustomersCount, text: t('attention.overdueCustomers', { count: kpis.overdueCustomersCount }), section: 'khata' },
    { key: 'claims', count: kpis.openClaimsCount ?? 0, text: t('attention.claimsDue', { count: kpis.openClaimsCount ?? 0 }), section: 'warranty' },
    { key: 'offline', count: offlineCount, text: t('attention.offlineSales', { count: offlineCount }), section: 'pos' },
    { key: 'approvals', count: kpis.pendingApprovalsCount ?? 0, text: t('attention.approvals', { count: kpis.pendingApprovalsCount ?? 0 }), section: 'governance' },
  ];
  const active = items.filter((item) => item.count > 0 && !(demo && item.section === 'governance'));

  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[13px]/5">
      <span className="font-medium text-[var(--ui-fg-base)]">{t('attention.title')}</span>
      {active.length === 0 && <StatusDot color="emerald">{t('attention.allClear')}</StatusDot>}
      {active.map((item) => (
        <DashboardStatusLink key={item.key} color="amber" onClick={() => onOpen(item.section)}>
          {item.text}
        </DashboardStatusLink>
      ))}
    </div>
  );
}
