import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';

export interface DashboardMaskedMoneyProps {
  value: number | null;
  currencyPrefix: string;
}

export function DashboardMaskedMoney({ value, currencyPrefix }: DashboardMaskedMoneyProps) {
  const { t } = useTranslation('dashboard');

  if (value === null) {
    return <span className="text-sm font-normal text-ui-fg-muted">{t('hiddenForRole')}</span>;
  }

  return <>{formatDisplayCurrency(value, currencyPrefix)}</>;
}
