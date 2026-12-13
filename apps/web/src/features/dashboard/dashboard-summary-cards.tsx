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
  tone?: 'neutral' | 'positive' | 'payable';
  negative?: boolean;
  onClick: () => void;
  children: ReactNode;
  footer?: string;
}

function resolveValueClass(tone: SummaryCardProps['tone'], negative: boolean): string {
  if (negative || tone === 'payable') {
    return 'text-rose-600 dark:text-rose-400';
  }

  if (tone === 'positive') {
    return 'text-emerald-600 dark:text-emerald-400';
  }

  return 'text-ui-fg-base';
}

function SummaryCard({ label, tone = 'neutral', negative = false, onClick, children, footer }: SummaryCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 cursor-pointer flex-col rounded-lg bg-ui-bg-base px-4 py-3 text-start shadow-elevation-card-rest outline-none transition-shadow hover:shadow-elevation-card-hover focus-visible:shadow-borders-focus sm:px-6 sm:py-4"
    >
      <span className="text-sm text-ui-fg-subtle">{label}</span>
      <span className={cn('font-mono-num mt-1 break-words text-base/6 font-medium sm:text-xl/7', resolveValueClass(tone, negative))}>
        {children}
      </span>
      {footer && <span className="mt-0.5 text-xs text-ui-fg-muted">{footer}</span>}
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
          <SummaryCard label={t('cards.toReceive')} tone="positive" negative={isNegative(kpis.receivablesOpen)} footer={allBranches} onClick={() => onOpen('khata')}>
            <DashboardMaskedMoney value={kpis.receivablesOpen} currencyPrefix={currencyPrefix} />
          </SummaryCard>
          <SummaryCard label={t('cards.toPay')} tone="payable" negative={isNegative(kpis.payablesOpenBills)} footer={allBranches} onClick={() => onOpen('purchases')}>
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
