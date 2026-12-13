import { formatDisplayCurrency } from '../../app/format-currency';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../app/locale-context';
import { Container, ContainerHeader } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { clearingReasonLabel } from './accounting-labels';
import type { ClearingLogItem } from './accounting.types';

export interface ClearingLogPanelProps {
  clearings: ClearingLogItem[];
}

export function ClearingLogPanel({ clearings }: ClearingLogPanelProps) {
  const { t } = useTranslation(['accounting', 'common']);
  const { currencyPrefix } = useLocale();

  return (
    <Container>
      <ContainerHeader title={t('clearing.title', { count: clearings.length })} />
      {clearings.length === 0 ? (
        <p className="px-6 py-8 text-center text-sm text-ui-fg-muted">{t('clearing.empty')}</p>
      ) : (
        <ul className="max-h-64 divide-y divide-ui-border-base overflow-y-auto text-sm">
          {clearings.map((entry) => {
            const route = `${entry.fromLabel} → ${entry.toUnitName}`;
            const detail = `${entry.reference} · ${clearingReasonLabel(t, entry.reason)}`;

            return (
              <li key={entry.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
                <div className="min-w-0">
                  <p title={route} className="truncate font-medium text-ui-fg-base">{route}</p>
                  <p title={detail} className="truncate text-xs text-ui-fg-muted">
                    <DateText value={entry.date} /> · {detail}
                  </p>
                </div>
                <span dir="ltr" className="shrink-0 font-mono-num font-medium text-emerald-600 dark:text-emerald-400">
                  {formatDisplayCurrency(entry.amount, currencyPrefix)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Container>
  );
}
