import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Container, ContainerHeader } from '../../components/ui/container';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { AccountingBasis, AccountingStatementsResponse } from './accounting.types';

export interface TrialBalanceTableProps {
  basis: AccountingBasis;
  trialBalance: AccountingStatementsResponse['trialBalance'];
}

const FOOT_CELL = 'h-12 px-4 py-2 text-end font-mono-num whitespace-nowrap last:pe-6';

export function TrialBalanceTable({ basis, trialBalance }: TrialBalanceTableProps) {
  const { t } = useTranslation(['accounting', 'common']);
  const { currencyPrefix } = useLocale();

  return (
    <Container className="min-w-0 lg:col-span-7">
      <ContainerHeader
        title={t('trial.title', { basis: t(`page.${basis}`) })}
        actions={
          <span className="font-mono-num text-sm text-ui-fg-subtle">
            {t('trial.totals', {
              debit: formatDisplayCurrency(trialBalance.totalClosingDebit, currencyPrefix),
              credit: formatDisplayCurrency(trialBalance.totalClosingCredit, currencyPrefix),
            })}
          </span>
        }
      />
      <TableContainer flush className="rounded-b-lg">
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="w-24">{t('common:fields.code')}</TableHeaderCell>
              <TableHeaderCell className="min-w-48">{t('common:fields.account')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-40">{t('common:fields.debit')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-40">{t('common:fields.credit')}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {trialBalance.rows.map((row) => (
              <TableRow key={row.accountCode}>
                <TableCell className="font-mono-num">{row.accountCode}</TableCell>
                <TableCell className="whitespace-normal font-medium text-ui-fg-base">{row.accountName}</TableCell>
                <TableCell isNumeric className="text-ui-fg-base">
                  {row.netDebit > 0 ? formatDisplayCurrency(row.netDebit, currencyPrefix) : '—'}
                </TableCell>
                <TableCell isNumeric className="text-ui-fg-base">
                  {row.netCredit > 0 ? formatDisplayCurrency(row.netCredit, currencyPrefix) : '—'}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <tfoot className="border-t border-ui-border-base font-medium text-ui-fg-base">
            <tr>
              <td colSpan={2} className="h-12 px-4 py-2 ps-6">{t('common:fields.total')}</td>
              <td className={FOOT_CELL}>{formatDisplayCurrency(trialBalance.totalClosingDebit, currencyPrefix)}</td>
              <td className={FOOT_CELL}>{formatDisplayCurrency(trialBalance.totalClosingCredit, currencyPrefix)}</td>
            </tr>
          </tfoot>
        </Table>
      </TableContainer>
    </Container>
  );
}
