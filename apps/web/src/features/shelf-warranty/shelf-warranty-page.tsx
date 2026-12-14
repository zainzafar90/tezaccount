import type { TFunction } from 'i18next';
import { AlertTriangle, Clock, PackageX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { formatDisplayDate, type DisplayDateFormat } from '../../app/format-date';
import { useLocale } from '../../app/locale-context';
import { useUrlPagedList } from '../../app/use-url-paged-list';
import { Badge, type BadgeColor } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader } from '../../components/ui/container';
import { useDateFormat } from '../../components/ui/date-text';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { LotSeverity } from '../khata/khata.types';
import { QuarantineStockTable } from './quarantine-stock-table';
import { useSettleQuarantineLot, useSettleSupplierRma, useShelfWarranty, type ShelfWarrantyLotItem } from './shelf-warranty.api';
import { SupplierRmaQueue } from './supplier-rma-queue';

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

function LotWarrantyTable({ lots }: { lots: ShelfWarrantyLotItem[] }) {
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

export function ShelfWarrantyPage() {
  const { t } = useTranslation(['warranty', 'common']);
  const claimsList = useUrlPagedList('c', 25);
  const shelfQuery = useShelfWarranty(claimsList.params);
  const settleMutation = useSettleSupplierRma();
  const settleLotMutation = useSettleQuarantineLot();

  if (shelfQuery.isError && !shelfQuery.data) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ui-tag-red-border bg-ui-tag-red-bg p-4 text-sm text-ui-tag-red-text">
        <span>{t('page.loadFailed', { message: apiErrorMessage(shelfQuery.error) })}</span>
        <Button size="xs" variant="outline" onClick={() => void shelfQuery.refetch()}>
          {t('common:actions.retry')}
        </Button>
      </div>
    );
  }

  if (shelfQuery.isPending || !shelfQuery.data) {
    return <PageSkeleton variant="table" label={t('page.loading')} />;
  }

  const sellableLots = shelfQuery.data.lots.filter((lot) => lot.warehouseType !== 'quarantine_claim');
  const quarantineLots = shelfQuery.data.lots.filter((lot) => lot.warehouseType === 'quarantine_claim');
  const expiredCount = sellableLots.filter((lot) => lot.severity === 'expired').length;
  const criticalCount = sellableLots.filter((lot) => lot.severity === 'critical_7d').length;
  const quarantineQty = quarantineLots.reduce((sum, lot) => sum + lot.qtyRemaining, 0);

  return (
    <div className="space-y-3">
      <Container>
        <ContainerHeader
          level="h1" title={t('page.title')} subtitle={t('page.subtitle')}
          actions={(
            <>
              <Badge color="rose"><AlertTriangle className="size-3.5" />{t('page.badges.expired', { count: expiredCount })}</Badge>
              <Badge color="amber"><Clock className="size-3.5" />{t('page.badges.critical', { count: criticalCount })}</Badge>
              <Badge color="zinc"><PackageX className="size-3.5" />{t('page.badges.quarantine', { count: quarantineQty })}</Badge>
            </>
          )}
        />
        <LotWarrantyTable lots={sellableLots} />
      </Container>

      <QuarantineStockTable
        lots={quarantineLots} isSettling={settleLotMutation.isPending}
        onSettleLot={(payload) =>
          settleLotMutation.mutate(payload, {
            onSuccess: (res) => toast.success(t('toast.quarantineSettled', { lotCode: res.lotCode, voucherNo: res.voucherNo })),
            onError: (err: Error) => toast.error(apiErrorMessage(err)),
          })
        }
      />

      <SupplierRmaQueue
        claims={shelfQuery.data.claims} total={shelfQuery.data.totalClaims} approvedTotal={shelfQuery.data.filteredApprovedTotal}
        list={claimsList} isSettling={settleMutation.isPending}
        onSettleRma={(payload) =>
          settleMutation.mutate(payload, {
            onSuccess: (res) => toast.success(t('toast.rmaSettled', { claimNumber: res.claimNumber })),
            onError: (err: Error) => toast.error(apiErrorMessage(err)),
          })
        }
      />
    </div>
  );
}
