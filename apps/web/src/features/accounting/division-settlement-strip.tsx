import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { Container, ContainerHeader } from '../../components/ui/container';
import type { BusinessUnitSummary } from '../khata/khata.types';

export interface DivisionSettlementStripProps {
  businessUnits: BusinessUnitSummary[];
}

export function DivisionSettlementStrip({ businessUnits }: DivisionSettlementStripProps) {
  const { t } = useTranslation('accounting');
  const { currencyPrefix } = useLocale();

  if (businessUnits.length === 0) {
    return null;
  }

  return (
    <Container>
      <ContainerHeader title={t('settlement.title')} />
      <div className="grid grid-cols-1 divide-y divide-ui-border-base md:grid-cols-3 md:divide-x md:divide-y-0 rtl:md:divide-x-reverse">
        {businessUnits.map((unit) => (
          <div key={unit.id} className="px-4 py-4 sm:px-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: unit.colorHex }} />
                <span className="truncate text-sm font-medium text-ui-fg-base">{unit.name}</span>
              </div>
              <Badge color="zinc" className="font-mono-num">
                {t('settlement.priority', { rank: unit.priorityRank })}
              </Badge>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
              <div>
                <dt className="text-ui-fg-subtle">{t('settlement.cashCollected')}</dt>
                <dd className="mt-0.5 font-mono-num text-sm font-medium text-emerald-600 dark:text-emerald-400">
                  {formatDisplayCurrency(unit.cashCollected, currencyPrefix)}
                </dd>
              </div>
              <div>
                <dt className="text-ui-fg-subtle">{t('settlement.openReceivables')}</dt>
                <dd className="mt-0.5 font-mono-num text-sm font-medium text-ui-fg-base">
                  {formatDisplayCurrency(unit.openReceivable, currencyPrefix)}
                </dd>
              </div>
              <div>
                <dt className="text-ui-fg-subtle">{t('settlement.grossProfit')}</dt>
                <dd className="mt-0.5 font-mono-num text-sm font-medium text-ui-fg-base">
                  {formatDisplayCurrency(unit.grossProfit, currencyPrefix)}
                </dd>
              </div>
              <div>
                <dt className="text-ui-fg-subtle">{t('settlement.sharedTillOwes')}</dt>
                <dd className="mt-0.5 font-mono-num text-sm font-medium text-amber-600 dark:text-amber-400">
                  {formatDisplayCurrency(unit.interUnitDue, currencyPrefix)}
                </dd>
              </div>
            </dl>
          </div>
        ))}
      </div>
    </Container>
  );
}
