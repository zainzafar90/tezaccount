import { formatDisplayCurrency } from '../../app/format-currency';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../app/locale-context';
import type { KhataOverviewResponse } from './khata.types';

export interface KhataSummaryStripProps {
  summary: KhataOverviewResponse['summary'];
}

export function KhataSummaryStrip({ summary }: KhataSummaryStripProps) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();

  return (
    <dl className="grid grid-cols-2 divide-x divide-ui-border-base">
      <div className="min-w-0 px-4 py-4 sm:px-6">
        <dt className="text-sm text-ui-fg-subtle">{t('youWillGet')}</dt>
        <dd className="font-mono-num mt-1 text-base/6 font-medium sm:text-lg/7 text-emerald-700 dark:text-emerald-400">
          {formatDisplayCurrency(summary.youWillGet, currencyPrefix)}
        </dd>
      </div>
      <div className="min-w-0 px-4 py-4 sm:px-6">
        <dt className="text-sm text-ui-fg-subtle">{t('cashCollected')}</dt>
        <dd className="font-mono-num mt-1 text-base/6 font-medium sm:text-lg/7 text-ui-fg-base">
          {formatDisplayCurrency(summary.cashCollected, currencyPrefix)}
        </dd>
      </div>
    </dl>
  );
}
