import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import type { AppSection, NavigateFn } from '../../app/nav-items';
import { useIsolatedDemo } from '../../app/review-mode';
import { StatusDot } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { useSessionQuery } from '../auth/auth.queries';
import { QuickExpenseDrawer } from '../banking/quick-expense-drawer';
import { ReceivePaymentDrawer } from '../khata/receive-payment-drawer';
import { createPosOfflineQueue } from '../pos/pos-offline-queue';
import type { DashboardOverviewResponse } from './dashboard.api';
import { DashboardMaskedMoney, DashboardStatusLink } from './dashboard-card';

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
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="font-medium text-ui-fg-base">{t('attention.title')}</span>
      {active.length === 0 && <StatusDot color="emerald">{t('attention.allClear')}</StatusDot>}
      {active.map((item) => (
        <DashboardStatusLink key={item.key} color="amber" onClick={() => onOpen(item.section)}>
          {item.text}
        </DashboardStatusLink>
      ))}
    </div>
  );
}

export interface DashboardTopSectionProps {
  kpis: DashboardOverviewResponse['kpis'];
  currencyPrefix: string;
  branchScoped?: boolean;
  showSummary: boolean;
  onNavigate: NavigateFn;
}

type OpenDrawer = 'receive' | 'expense' | null;

export function DashboardTopSection({ kpis, currencyPrefix, branchScoped, onNavigate, showSummary }: DashboardTopSectionProps) {
  const { t } = useTranslation('dashboard');
  const [drawer, setDrawer] = useState<OpenDrawer>(null);
  const offlineCount = usePosOfflineCount();
  const close = () => setDrawer(null);

  return (
    <section className="space-y-3">
      {showSummary && <DashboardSummaryCards kpis={kpis} currencyPrefix={currencyPrefix} branchScoped={branchScoped} onOpen={(section) => onNavigate(section)} />}

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <Button size="sm" variant="primary" onClick={() => onNavigate('pos')}>
            <Plus className="size-3.5" /> {t('actions.sale')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setDrawer('receive')}>
            <Plus className="size-3.5" /> {t('actions.receivePayment')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate('new-supplier-bill')}>
            <Plus className="size-3.5" /> {t('actions.purchase')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setDrawer('expense')}>
            <Plus className="size-3.5" /> {t('actions.expense')}
          </Button>
        </div>

        <DashboardAttentionRow kpis={kpis} offlineCount={offlineCount} onOpen={(section) => onNavigate(section)} />
      </div>

      {drawer === 'receive' && <ReceivePaymentDrawer open onClose={close} />}
      {drawer === 'expense' && <QuickExpenseDrawer open onClose={close} />}
    </section>
  );
}

function usePosOfflineCount(): number {
  const session = useSessionQuery().data;
  const orgId = session?.organization?.id;
  const userId = session?.user.id;

  if (!orgId || !userId) {
    return 0;
  }

  try {
    return createPosOfflineQueue(orgId, userId).list().length;
  } catch {
    return 0;
  }
}
