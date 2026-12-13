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
      className="ui-card flex min-w-0 cursor-pointer flex-col items-start p-4 text-start transition-colors hover:bg-ui-hover sm:px-6"
    >
      <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{label}</p>
      <p className={cn('font-mono-num mt-2 max-w-full text-base font-semibold tabular-nums sm:text-xl', tone)}>{children}</p>
      {footer && <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">{footer}</p>}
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
      <SummaryCard label={t('cards.cashInHand')} tone="text-zinc-950 dark:text-white" footer={allBranches} onClick={() => onOpen('banking')}>
        <DashboardMaskedMoney value={kpis.cashInHand} currencyPrefix={currencyPrefix} />
      </SummaryCard>
      <SummaryCard
        label={t('cards.todaySales')}
        tone="text-zinc-950 dark:text-white"
        footer={t('cards.salesCount', { count: kpis.todaySalesCount })}
        onClick={() => onOpen('sales-invoices')}
      >
        <DashboardMaskedMoney value={kpis.todaySalesAmount} currencyPrefix={currencyPrefix} />
      </SummaryCard>
    </div>
  );
}
