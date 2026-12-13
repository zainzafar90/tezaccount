import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { formatDisplayDate, type DisplayDateFormat } from '../../app/format-date';
import { useLocale } from '../../app/locale-context';
import { Badge, type BadgeColor } from '../../components/ui/badge';
import { useDateFormat } from '../../components/ui/date-text';
import { TableContainer } from '../../components/ui/table-container';
import type { LotSeverity } from '../khata/khata.types';
import type { ShelfWarrantyLotItem } from './shelf-warranty.types';

export interface LotWarrantyTableProps {
  lots: ShelfWarrantyLotItem[];
}

const SEVERITY_COLOR: Record<LotSeverity, BadgeColor> = {
  expired: 'rose',
  critical_7d: 'amber',
  warning_15d: 'amber',
  watch_30d: 'sky',
  healthy: 'emerald',
};

function formatDeadlineLabel(lot: ShelfWarrantyLotItem, t: TFunction<'warranty'>, dateFormat: DisplayDateFormat): string {
  if (lot.severity === 'expired') {
    return t('lots.deadlineExpired', { days: Math.abs(lot.supplierDaysRemaining ?? 0) });
  }

  return t('lots.deadlineLeft', { days: lot.supplierDaysRemaining, date: formatDisplayDate(lot.supplierWarrantyUntil, dateFormat) });
}

export function LotWarrantyTable({ lots }: LotWarrantyTableProps) {
  const { currencyPrefix } = useLocale();
  const dateFormat = useDateFormat();
  const { t } = useTranslation(['warranty', 'common']);

  return (
    <TableContainer>
      <table className="w-full text-start">
        <thead>
          <tr>
            <th className="whitespace-nowrap px-3.5 py-2.5">{t('lots.columns.lot')}</th>
            <th className="whitespace-nowrap px-3.5 py-2.5">{t('lots.columns.productDivision')}</th>
            <th className="whitespace-nowrap px-3.5 py-2.5">{t('common:fields.supplier')}</th>
            <th className="whitespace-nowrap px-3.5 py-2.5 text-end">{t('lots.columns.qtyValue')}</th>
            <th className="whitespace-nowrap px-3.5 py-2.5">{t('lots.columns.shelfWarranty')}</th>
            <th className="whitespace-nowrap px-3.5 py-2.5">{t('lots.columns.ifSoldToday')}</th>
          </tr>
        </thead>
        <tbody>
          {lots.map((lot) => (
            <tr key={lot.id}>
              <td className="px-3.5 py-2 font-mono-num text-xs font-medium text-[var(--ui-fg-base)]">
                {lot.lotCode}
              </td>
              <td className="px-3.5 py-2">
                <p className="font-medium text-[var(--ui-fg-base)]">{lot.productName}</p>
                <p className="text-xs text-[var(--ui-fg-muted)]">
                  {t('lots.received', { unit: lot.businessUnitName, date: formatDisplayDate(lot.receivedDate, dateFormat) })}
                  {lot.shelfExpiryDate ? t('lots.physicalExpiry', { date: formatDisplayDate(lot.shelfExpiryDate, dateFormat) }) : ''}
                </p>
              </td>
              <td className="px-3.5 py-2 text-xs text-[var(--ui-fg-subtle)]">{lot.supplierName}</td>
              <td className="px-3.5 py-2 text-end font-mono-num text-xs">
                <p className="font-medium text-[var(--ui-fg-base)]">{t('lots.units', { count: lot.qtyRemaining })}</p>
                <p className="text-[var(--ui-fg-muted)]">
                  {formatDisplayCurrency(lot.stockValue, currencyPrefix)}
                </p>
              </td>
              <td className="px-3.5 py-2">
                {lot.supplierWarrantyUntil ? (
                  <Badge color={SEVERITY_COLOR[lot.severity]} className="font-mono-num">
                    {formatDeadlineLabel(lot, t, dateFormat)}
                  </Badge>
                ) : (
                  <span className="text-xs text-[var(--ui-fg-muted)]">{t('lots.noneConfigured')}</span>
                )}
              </td>
              <td className="px-3.5 py-2 text-xs whitespace-normal">
                {lot.ifSoldTodayClaimExpiresAt ? (
                  <span className="font-medium text-emerald-600 dark:text-emerald-400">
                    {t('lots.validUntil', { date: formatDisplayDate(lot.ifSoldTodayClaimExpiresAt, dateFormat) })}
                  </span>
                ) : (
                  <span className="font-semibold text-rose-600 dark:text-rose-400">
                    {t('lots.noWarranty')}
                  </span>
                )}
                {lot.ifSoldTodayWarning && (
                  <p className="mt-0.5 max-w-[34ch] text-xs text-amber-700 dark:text-amber-300">
                    {lot.ifSoldTodayWarning}
                  </p>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableContainer>
  );
}
