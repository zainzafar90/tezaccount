import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { AppSection } from '../../app/nav-items';
import { cn } from '../../components/ui/cn';
import type { DashboardOverviewResponse } from './dashboard.api';
import { DashboardMaskedMoney } from './dashboard-masked-money';

export interface DashboardSummaryCardsProps {
  kpis: DashboardOverviewResponse['kpis'];
  currencyPrefix: string;
  branchScoped?: boolean;
  onOpen: (section: AppSection) => void;
}

interface SummaryCardProps {
  label: string;
  tone: string;
  onClick: () => void;
  children: ReactNode;
  footer?: string;
}

function SummaryCard({ label, tone, onClick, children, footer }: SummaryCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="ui-card cursor-pointer p-4 text-start transition-colors hover:bg-[var(--ui-bg-base-hover)]"
    >
      <p className="text-xs font-medium text-[var(--ui-fg-muted)]">{label}</p>
      <p className={cn('font-mono-num mt-1.5 text-lg font-semibold tabular-nums', tone)}>{children}</p>
      {footer && <p className="mt-1 text-[11px] text-[var(--ui-fg-muted)]">{footer}</p>}
    </button>
  );
}

export function DashboardSummaryCards({ kpis, currencyPrefix, branchScoped = false, onOpen }: DashboardSummaryCardsProps) {
  const { t } = useTranslation('dashboard');
  const allBranches = branchScoped ? undefined : t('cards.allBranches');

  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {!branchScoped && (
        <>
          <SummaryCard label={t('cards.toReceive')} tone="text-emerald-600 dark:text-emerald-400" footer={allBranches} onClick={() => onOpen('khata')}>
            <DashboardMaskedMoney value={kpis.receivablesOpen} currencyPrefix={currencyPrefix} />
          </SummaryCard>
          <SummaryCard label={t('cards.toPay')} tone="text-rose-600 dark:text-rose-400" footer={allBranches} onClick={() => onOpen('purchases')}>
            <DashboardMaskedMoney value={kpis.payablesOpenBills} currencyPrefix={currencyPrefix} />
          </SummaryCard>
        </>
      )}
      <SummaryCard label={t('cards.cashInHand')} tone="text-[var(--ui-fg-base)]" footer={allBranches} onClick={() => onOpen('banking')}>
        <DashboardMaskedMoney value={kpis.cashInHand} currencyPrefix={currencyPrefix} />
      </SummaryCard>
      <SummaryCard
        label={t('cards.todaySales')}
        tone="text-[var(--ui-fg-base)]"
        footer={t('cards.salesCount', { count: kpis.todaySalesCount })}
        onClick={() => onOpen('sales-invoices')}
      >
        <DashboardMaskedMoney value={kpis.todaySalesAmount} currencyPrefix={currencyPrefix} />
      </SummaryCard>
    </div>
  );
}
