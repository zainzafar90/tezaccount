import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { FxOverviewDto } from './fx.api';

export interface FxOverviewTableProps {
  data: FxOverviewDto;
  currencyPrefix: string;
  className?: string;
}

export function FxRatesCard({ data, className }: FxOverviewTableProps) {
  const { t } = useTranslation(['fx', 'common']);

  return (
    <Container className={cn('min-w-0', className)}>
      <ContainerHeader title={t('page.ratesTitle')} />
      <TableContainer flush className="rounded-b-lg">
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="min-w-32">{t('page.pair')}</TableHeaderCell>
              <TableHeaderCell className="w-32">{t('page.effective')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-32">{t('page.rate')}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {data.rates.length === 0 && <TableEmptyRow colSpan={3}>{t('page.noRates')}</TableEmptyRow>}
            {data.rates.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-mono-num font-medium text-ui-fg-base">
                  {r.currencyCode} / {data.baseCurrency}
                </TableCell>
                <TableCell className="font-mono-num"><DateText value={r.effectiveDate} /></TableCell>
                <TableCell isNumeric className="text-ui-fg-base">{r.rateToBase.toFixed(4)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Container>
  );
}

export function FxRevaluationsCard({ data, currencyPrefix, className }: FxOverviewTableProps) {
  const { t } = useTranslation(['fx', 'common']);

  return (
    <Container className={cn('min-w-0', className)}>
      <ContainerHeader title={t('page.revalTitle')} />
      <TableContainer flush className="rounded-b-lg">
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="min-w-44">{t('page.voucher')}</TableHeaderCell>
              <TableHeaderCell className="min-w-48">{t('common:fields.account')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-40">{t('page.foreignBal')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-32">{t('page.closingRate')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-40">{t('page.gainLoss')}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {data.revaluations.length === 0 && <TableEmptyRow colSpan={5}>{t('page.noReval')}</TableEmptyRow>}
            {data.revaluations.map((rev) => {
              const account = `${rev.accountCode} ${rev.accountName}`;
              const gain = rev.gainLoss >= 0;

              return (
                <TableRow key={rev.id}>
                  <TableCell>
                    <p className="font-mono-num font-medium text-ui-fg-base">{rev.voucherNo}</p>
                    {rev.reversalDate && (
                      <p className="text-xs text-ui-fg-muted">
                        {t('page.autoReversal')} <DateText value={rev.reversalDate} />
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="max-w-64 truncate" title={account}>{account}</TableCell>
                  <TableCell isNumeric className="text-ui-fg-base">{formatDisplayCurrency(rev.foreignBalance, rev.currencyCode)}</TableCell>
                  <TableCell isNumeric>{rev.closingRateText ?? rev.closingRate.toFixed(4)}</TableCell>
                  <TableCell isNumeric className={cn('font-medium', gain ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
                    {gain ? '+' : ''}
                    {formatDisplayCurrency(rev.gainLoss, currencyPrefix)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </Container>
  );
}
