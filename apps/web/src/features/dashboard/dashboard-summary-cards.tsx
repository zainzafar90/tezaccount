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
  negative?: boolean;
  onClick: () => void;
  children: ReactNode;
  footer?: string;
}

function SummaryCard({ label, negative = false, onClick, children, footer }: SummaryCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 cursor-pointer flex-col rounded-lg bg-[var(--ui-bg-base)] px-4 py-3 text-start shadow-[var(--ui-elevation-card-rest)] outline-none transition-[background-color,box-shadow] hover:bg-[var(--ui-bg-base-hover)] hover:shadow-[var(--ui-elevation-card-hover)] focus-visible:shadow-[var(--ui-shadow-focus)] sm:px-5 sm:py-4"
    >
      <span className="text-xs/5 font-medium text-[var(--ui-fg-muted)]">{label}</span>
      <span
        className={cn(
          'font-mono-num mt-1 break-words text-base/6 font-medium tabular-nums sm:text-xl/7',
          negative ? 'text-rose-600 dark:text-rose-400' : 'text-[var(--ui-fg-base)]'
        )}
      >
        {children}
      </span>
      {footer && <span className="mt-1 text-xs text-[var(--ui-fg-muted)]">{footer}</span>}
    </button>
  );
}

function isNegative(value: number | null) {
  return value !== null && value < 0;
}

export function DashboardSummaryCards({ kpis, currencyPrefix, branchScoped = false, onOpen }: DashboardSummaryCardsProps) {
  const { t } = useTranslation('dashboard');
  const allBranches = branchScoped ? undefined : t('cards.allBranches');

  return (
    <div className={cn('grid grid-cols-2 gap-3', !branchScoped && 'xl:grid-cols-4')}>
      {!branchScoped && (
        <>
          <SummaryCard label={t('cards.toReceive')} negative={isNegative(kpis.receivablesOpen)} footer={allBranches} onClick={() => onOpen('khata')}>
            <DashboardMaskedMoney value={kpis.receivablesOpen} currencyPrefix={currencyPrefix} />
          </SummaryCard>
          <SummaryCard label={t('cards.toPay')} negative={isNegative(kpis.payablesOpenBills)} footer={allBranches} onClick={() => onOpen('purchases')}>
            <DashboardMaskedMoney value={kpis.payablesOpenBills} currencyPrefix={currencyPrefix} />
          </SummaryCard>
        </>
      )}
      <SummaryCard label={t('cards.cashInHand')} negative={isNegative(kpis.cashInHand)} footer={allBranches} onClick={() => onOpen('banking')}>
        <DashboardMaskedMoney value={kpis.cashInHand} currencyPrefix={currencyPrefix} />
      </SummaryCard>
      <SummaryCard
        label={t('cards.todaySales')}
        negative={isNegative(kpis.todaySalesAmount)}
        footer={t('cards.salesCount', { count: kpis.todaySalesCount })}
        onClick={() => onOpen('sales-invoices')}
      >
        <DashboardMaskedMoney value={kpis.todaySalesAmount} currencyPrefix={currencyPrefix} />
      </SummaryCard>
    </div>
  );
}
