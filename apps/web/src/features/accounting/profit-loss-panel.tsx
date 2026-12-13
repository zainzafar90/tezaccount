import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import type { AccountingBasis, AccountingStatementsResponse } from './accounting.types';

export interface ProfitLossPanelProps {
  basis: AccountingBasis;
  profitAndLoss: AccountingStatementsResponse['profitAndLoss'];
}

export function ProfitLossPanel({ basis, profitAndLoss }: ProfitLossPanelProps) {
  const { t } = useTranslation('accounting');
  const { currencyPrefix } = useLocale();

  return (
    <Container>
      <ContainerHeader title={t('profitLoss.title', { basis: t(`page.${basis}`) })} />
      <ContainerSection className="space-y-2 text-sm">
        <div className="flex justify-between gap-4">
          <span className="text-ui-fg-subtle">{t('profitLoss.netRevenue')}</span>
          <span className="font-mono-num font-medium text-ui-fg-base">
            {formatDisplayCurrency(profitAndLoss.revenue, currencyPrefix)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-ui-fg-subtle">{t('profitLoss.cogs')}</span>
          <span className="font-mono-num text-rose-600 dark:text-rose-400">
            {formatDisplayCurrency(-profitAndLoss.costOfSales, currencyPrefix)}
          </span>
        </div>
        <div className="flex justify-between gap-4 border-t border-ui-border-base pt-2 font-medium">
          <span className="text-ui-fg-base">{t('profitLoss.grossProfit')}</span>
          <span className="font-mono-num text-emerald-600 dark:text-emerald-400">
            {formatDisplayCurrency(profitAndLoss.grossProfit, currencyPrefix)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-ui-fg-subtle">{t('profitLoss.opex')}</span>
          <span className="font-mono-num text-ui-fg-subtle">
            {formatDisplayCurrency(-profitAndLoss.operatingExpenses, currencyPrefix)}
          </span>
        </div>
        <div className="flex justify-between gap-4 border-t border-ui-border-strong pt-2.5 text-base font-medium">
          <span className="text-ui-fg-base">{t('profitLoss.netProfit')}</span>
          <span className="font-mono-num text-emerald-600 dark:text-emerald-400">
            {formatDisplayCurrency(profitAndLoss.netProfit, currencyPrefix)}
          </span>
        </div>
      </ContainerSection>
    </Container>
  );
}
