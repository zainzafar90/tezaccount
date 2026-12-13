import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { TableContainer } from '../../components/ui/table-container';
import type { AccountingBasis, AccountingStatementsResponse } from './accounting.types';

export interface TrialBalanceTableProps {
  basis: AccountingBasis;
  trialBalance: AccountingStatementsResponse['trialBalance'];
}

export function TrialBalanceTable({ basis, trialBalance }: TrialBalanceTableProps) {
  const { t } = useTranslation(['accounting', 'common']);
  const { currencyPrefix } = useLocale();

  return (
    <TableContainer className="lg:col-span-7">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] px-4 py-2.5">
        <h3 className="text-xs font-medium text-[var(--ui-fg-subtle)]">
          {t('trial.title', { basis: t(`page.${basis}`) })}
        </h3>
        <span className="font-mono-num text-xs font-medium text-[var(--ui-fg-base)]">
          {t('trial.totals', {
            debit: formatDisplayCurrency(trialBalance.totalClosingDebit, currencyPrefix),
            credit: formatDisplayCurrency(trialBalance.totalClosingCredit, currencyPrefix),
          })}
        </span>
      </div>
      <table className="w-full text-start">
        <thead>
          <tr>
            <th className="whitespace-nowrap px-3.5 py-2.5">{t('common:fields.code')}</th>
            <th className="px-3.5 py-2.5">{t('common:fields.account')}</th>
            <th className="whitespace-nowrap px-3.5 py-2.5 text-end">{t('common:fields.debit')}</th>
            <th className="whitespace-nowrap px-3.5 py-2.5 text-end">{t('common:fields.credit')}</th>
          </tr>
        </thead>
        <tbody>
          {trialBalance.rows.map((row) => (
            <tr key={row.accountCode}>
              <td className="px-3.5 py-2 font-mono-num text-[var(--ui-fg-muted)]">
                {row.accountCode}
              </td>
              <td className="whitespace-normal px-3.5 py-2 font-medium text-[var(--ui-fg-base)]">
                {row.accountName}
              </td>
              <td className="px-3.5 py-2 text-end font-mono-num text-[var(--ui-fg-base)]">
                {row.netDebit > 0 ? formatDisplayCurrency(row.netDebit, currencyPrefix) : '—'}
              </td>
              <td className="px-3.5 py-2 text-end font-mono-num text-[var(--ui-fg-base)]">
                {row.netCredit > 0 ? formatDisplayCurrency(row.netCredit, currencyPrefix) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-[var(--ui-border-strong)] bg-[var(--ui-bg-subtle)] font-mono-num font-semibold text-[var(--ui-fg-base)]">
          <tr>
            <td colSpan={2} className="px-3.5 py-2.5">
              {t('common:fields.total')}
            </td>
            <td className="px-3.5 py-2.5 text-end">
              {formatDisplayCurrency(trialBalance.totalClosingDebit, currencyPrefix)}
            </td>
            <td className="px-3.5 py-2.5 text-end">
              {formatDisplayCurrency(trialBalance.totalClosingCredit, currencyPrefix)}
            </td>
          </tr>
        </tfoot>
      </table>
    </TableContainer>
  );
}
