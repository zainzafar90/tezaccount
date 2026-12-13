import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatCurrency, formatDisplayCurrency } from '../../app/format-currency';
import { Badge } from '../../components/ui/badge';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader } from '../../components/ui/container';
import type { DashboardOverviewResponse, ExpenseBreakdownItem } from './dashboard.api';
import { DashboardCardLink, DashboardMeter } from './dashboard-card';
import { DashboardMaskedMoney } from './dashboard-masked-money';

export interface DashboardProfitLossCardProps {
  kpis: DashboardOverviewResponse['kpis'];
  expenseBreakdown?: ExpenseBreakdownItem[];
  unitSummary: DashboardOverviewResponse['unitSummary'];
  showDivisions: boolean;
  currencyPrefix: string;
  onOpenReport: () => void;
}

function PnlRow({ label, children, strong = false }: { label: string; children: ReactNode; strong?: boolean }) {
  return (
    <div className={cn('flex items-center justify-between gap-3 text-sm', strong ? 'font-medium text-ui-fg-base' : 'text-ui-fg-subtle')}>
      <span className="min-w-0 truncate" title={label}>{label}</span>
      {children}
    </div>
  );
}

function PnlSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="px-4 py-4 sm:px-6">
      <h3 className="text-sm font-medium text-ui-fg-base">{title}</h3>
      <div className="mt-2 space-y-2">{children}</div>
    </div>
  );
}

export function DashboardProfitLossCard({
  kpis,
  expenseBreakdown = [],
  unitSummary,
  showDivisions,
  currencyPrefix,
  onOpenReport,
}: DashboardProfitLossCardProps) {
  const { t } = useTranslation('dashboard');
  const rev = Math.max(0, kpis.revenue);
  const netProfit = kpis.netProfit ?? 0;
  const exp = Math.max(0, kpis.expenses ?? 0);
  const profitPositive = Math.max(0, netProfit);
  const netMarginPct = rev > 0 ? Math.round((netProfit / rev) * 1000) / 10 : 0;
  const expShare = rev > 0 ? Math.min(100, (exp / rev) * 100) : 0;
  const profitShare = rev > 0 && netProfit > 0 ? Math.max(0, 100 - expShare) : 0;
  const maxDriver = expenseBreakdown[0]?.amount ?? 0;
  const segments = [
    { key: 'expenses', pct: expShare, className: 'bg-rose-500 dark:bg-rose-400' },
    { key: 'profit', pct: profitShare, className: 'bg-emerald-600 dark:bg-emerald-500' },
  ].filter((segment) => segment.pct > 0);

  return (
    <Container className="flex flex-col">
      <ContainerHeader
        title={t('profitLoss.title')}
        badge={rev > 0 && kpis.netProfit !== null && (
          <Badge color={netProfit >= 0 ? 'emerald' : 'rose'} className="font-mono-num">
            {t('profitLoss.netMargin', { pct: netMarginPct })}
          </Badge>
        )}
        actions={<DashboardCardLink label={t('profitLoss.reports')} onClick={onOpenReport} />}
      />

      <div className="px-4 py-4 sm:px-6">
        {rev > 0 && (exp > 0 || profitPositive > 0) && <DashboardMeter className="mb-4" segments={segments} />}
        <div className="space-y-2.5">
          <PnlRow label={t('profitLoss.salesRevenue')}>
            <span className="font-mono-num text-ui-fg-base">{formatDisplayCurrency(kpis.revenue, currencyPrefix)}</span>
          </PnlRow>
          <PnlRow label={t('profitLoss.costAndExpenses')}>
            <span className="font-mono-num text-ui-fg-base">
              <DashboardMaskedMoney value={kpis.expenses} currencyPrefix={currencyPrefix} />
            </span>
          </PnlRow>
          <div className="border-t border-ui-border-base pt-2.5">
            <PnlRow label={t('profitLoss.netProfit')} strong>
              <span className={cn('font-mono-num', netProfit < 0 && 'text-ui-fg-error')}>
                <DashboardMaskedMoney value={kpis.netProfit} currencyPrefix={currencyPrefix} />
              </span>
            </PnlRow>
          </div>
        </div>
      </div>

      {expenseBreakdown.length > 1 && maxDriver > 0 && (
        <PnlSection title={t('profitLoss.costDrivers')}>
          {expenseBreakdown.slice(0, 4).map((item) => (
            <div key={item.accountCode} className="space-y-1 text-sm">
              <PnlRow label={item.accountName}>
                <span className="font-mono-num shrink-0 text-ui-fg-base">{formatDisplayCurrency(item.amount, currencyPrefix)}</span>
              </PnlRow>
              <DashboardMeter
                segments={[{
                  key: item.accountCode,
                  pct: Math.max(4, Math.round((item.amount / maxDriver) * 100)),
                  className: item.isCogs ? 'bg-amber-500 dark:bg-amber-400' : 'bg-rose-500 dark:bg-rose-400',
                }]}
              />
            </div>
          ))}
        </PnlSection>
      )}

      {showDivisions && unitSummary.length > 0 && (
        <PnlSection title={t('profitLoss.divisionCashbox')}>
          {unitSummary.map((u) => (
            <PnlRow key={u.id} label={u.name}>
              <span dir="ltr" className="font-mono-num shrink-0 text-emerald-700 dark:text-emerald-400">
                +{formatCurrency(u.collected, '')} <span className="text-ui-fg-muted">/ {formatCurrency(u.receivable, '')}</span>
              </span>
            </PnlRow>
          ))}
        </PnlSection>
      )}
    </Container>
  );
}
