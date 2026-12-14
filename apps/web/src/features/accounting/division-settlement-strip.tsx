import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { Container, ContainerHeader } from '../../components/ui/container';
import type { BusinessUnitSummary } from '../khata/khata.types';

export function DivisionSettlementStrip({ businessUnits }: { businessUnits: BusinessUnitSummary[] }) {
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
              {[
                { label: t('settlement.cashCollected'), value: unit.cashCollected, tone: 'text-emerald-600 dark:text-emerald-400' },
                { label: t('settlement.openReceivables'), value: unit.openReceivable, tone: 'text-ui-fg-base' },
                { label: t('settlement.grossProfit'), value: unit.grossProfit, tone: 'text-ui-fg-base' },
                { label: t('settlement.sharedTillOwes'), value: unit.interUnitDue, tone: 'text-amber-600 dark:text-amber-400' },
              ].map((stat) => (
                <div key={stat.label}>
                  <dt className="text-ui-fg-subtle">{stat.label}</dt>
                  <dd className={`mt-0.5 font-mono-num text-sm font-medium ${stat.tone}`}>{formatDisplayCurrency(stat.value, currencyPrefix)}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </Container>
  );
}
