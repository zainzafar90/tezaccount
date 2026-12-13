import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { DateText } from '../../components/ui/date-text';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { TableContainer } from '../../components/ui/table-container';
import type { NominalActivityRowItem } from './accounting.types';

export interface NominalActivityTableProps {
  rows: NominalActivityRowItem[];
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (next: number) => void;
}

export function NominalActivityTable({ rows, total, page, pageSize, onPageChange }: NominalActivityTableProps) {
  const { t } = useTranslation(['accounting', 'common']);
  const { currencyPrefix } = useLocale();

  return (
    <div className="space-y-2">
    <TableContainer>
      <div className="border-b border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] px-4 py-2.5">
        <h3 className="text-xs font-medium text-[var(--ui-fg-subtle)]">
          {t('activity.title')}
        </h3>
      </div>
      <table className="w-full text-start">
        <thead>
          <tr>
            <th className="whitespace-nowrap px-3.5 py-2.5">{t('common:fields.date')}</th>
            <th className="whitespace-nowrap px-3.5 py-2.5">{t('activity.voucher')}</th>
            <th className="whitespace-nowrap px-3.5 py-2.5">{t('common:fields.account')}</th>
            <th className="whitespace-nowrap px-3.5 py-2.5">{t('common:fields.businessUnit')}</th>
            <th className="whitespace-nowrap px-3.5 py-2.5">{t('common:fields.description')}</th>
            <th className="whitespace-nowrap px-3.5 py-2.5 text-end">{t('common:fields.debit')}</th>
            <th className="whitespace-nowrap px-3.5 py-2.5 text-end">{t('common:fields.credit')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr key={`${row.entryId}-${row.accountCode}-${idx}`}>
              <td className="whitespace-nowrap px-3.5 py-2 font-mono-num text-[var(--ui-fg-muted)]"><DateText value={row.date} /></td>
              <td className="whitespace-nowrap px-3.5 py-2 font-mono-num font-medium text-[var(--ui-fg-base)]">
                {row.voucherNo}
              </td>
              <td className="px-3.5 py-2 text-[var(--ui-fg-base)]">
                <span className="font-mono-num text-[var(--ui-fg-muted)]">{row.accountCode}</span>{' '}
                {row.accountName}
              </td>
              <td className="whitespace-nowrap px-3.5 py-2 text-[var(--ui-fg-subtle)]">{row.businessUnitName}</td>
              <td className="max-w-md whitespace-normal break-words px-3.5 py-2 text-[var(--ui-fg-muted)]">{row.description}</td>
              <td className="whitespace-nowrap px-3.5 py-2 text-end font-mono-num text-[var(--ui-fg-base)]" dir="ltr">
                {row.debit > 0 ? formatDisplayCurrency(row.debit, currencyPrefix) : '—'}
              </td>
              <td className="whitespace-nowrap px-3.5 py-2 text-end font-mono-num text-[var(--ui-fg-base)]" dir="ltr">
                {row.credit > 0 ? formatDisplayCurrency(row.credit, currencyPrefix) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableContainer>
    <PaginationBar page={page} pageSize={pageSize} total={total} onPageChange={onPageChange} />
    </div>
  );
}
