import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { formatDisplayDate, type DisplayDateFormat } from '../../app/format-date';
import { useLocale } from '../../app/locale-context';
import { Badge, type BadgeColor } from '../../components/ui/badge';
import { useDateFormat } from '../../components/ui/date-text';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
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
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <TableHeaderCell>{t('lots.columns.lot')}</TableHeaderCell>
            <TableHeaderCell className="min-w-44">{t('lots.columns.productDivision')}</TableHeaderCell>
            <TableHeaderCell className="min-w-28">{t('common:fields.supplier')}</TableHeaderCell>
            <TableHeaderCell align="end">{t('lots.columns.qtyValue')}</TableHeaderCell>
            <TableHeaderCell>{t('lots.columns.shelfWarranty')}</TableHeaderCell>
            <TableHeaderCell className="min-w-56">{t('lots.columns.ifSoldToday')}</TableHeaderCell>
          </tr>
        </TableHead>
        <TableBody>
          {lots.length === 0 && <TableEmptyRow colSpan={6}>{t('lots.empty')}</TableEmptyRow>}
          {lots.map((lot) => (
            <TableRow key={lot.id}>
              <TableCell className="max-w-60">
                <span title={lot.lotCode} className="block truncate font-mono-num font-medium text-ui-fg-base">{lot.lotCode}</span>
              </TableCell>
              <TableCell className="max-w-60">
                <p title={lot.productName} className="truncate font-medium text-ui-fg-base">{lot.productName}</p>
                <p className="truncate text-ui-fg-subtle">
                  {t('lots.received', { unit: lot.businessUnitName, date: formatDisplayDate(lot.receivedDate, dateFormat) })}
                  {lot.shelfExpiryDate ? t('lots.physicalExpiry', { date: formatDisplayDate(lot.shelfExpiryDate, dateFormat) }) : ''}
                </p>
              </TableCell>
              <TableCell className="max-w-36">
                <span title={lot.supplierName} className="block truncate">{lot.supplierName}</span>
              </TableCell>
              <TableCell isNumeric>
                <p className="font-medium text-ui-fg-base">{t('lots.units', { count: lot.qtyRemaining })}</p>
                <p>{formatDisplayCurrency(lot.stockValue, currencyPrefix)}</p>
              </TableCell>
              <TableCell>
                {lot.supplierWarrantyUntil ? (
                  <Badge color={SEVERITY_COLOR[lot.severity]} className="font-mono-num">
                    {formatDeadlineLabel(lot, t, dateFormat)}
                  </Badge>
                ) : (
                  <span className="text-ui-fg-muted">{t('lots.noneConfigured')}</span>
                )}
              </TableCell>
              <TableCell className="whitespace-normal">
                {lot.ifSoldTodayClaimExpiresAt ? (
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    {t('lots.validUntil', { date: formatDisplayDate(lot.ifSoldTodayClaimExpiresAt, dateFormat) })}
                  </span>
                ) : (
                  <span className="font-medium text-rose-700 dark:text-rose-400">{t('lots.noWarranty')}</span>
                )}
                {lot.ifSoldTodayWarning && (
                  <p className="mt-0.5 max-w-[48ch] text-amber-700 dark:text-amber-300">{lot.ifSoldTodayWarning}</p>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
