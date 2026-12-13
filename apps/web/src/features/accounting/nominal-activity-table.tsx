import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Container, ContainerHeader } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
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
    <Container>
      <ContainerHeader title={t('activity.title')} />
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="w-32">{t('common:fields.date')}</TableHeaderCell>
              <TableHeaderCell className="min-w-48">{t('activity.voucher')}</TableHeaderCell>
              <TableHeaderCell className="min-w-56">{t('common:fields.account')}</TableHeaderCell>
              <TableHeaderCell className="min-w-32">{t('common:fields.businessUnit')}</TableHeaderCell>
              <TableHeaderCell className="min-w-56">{t('common:fields.description')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-40">{t('common:fields.debit')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-40">{t('common:fields.credit')}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {rows.length === 0 && <TableEmptyRow colSpan={7}>{t('activity.empty')}</TableEmptyRow>}
            {rows.map((row, idx) => {
              const account = `${row.accountCode} ${row.accountName}`;

              return (
                <TableRow key={`${row.entryId}-${row.accountCode}-${idx}`}>
                  <TableCell className="font-mono-num"><DateText value={row.date} /></TableCell>
                  <TableCell className="font-mono-num font-medium text-ui-fg-base">{row.voucherNo}</TableCell>
                  <TableCell className="max-w-72 truncate" title={account}>
                    <span className="font-mono-num text-ui-fg-muted">{row.accountCode}</span>{' '}
                    <span className="text-ui-fg-base">{row.accountName}</span>
                  </TableCell>
                  <TableCell className="max-w-48 truncate" title={row.businessUnitName}>{row.businessUnitName}</TableCell>
                  <TableCell className="max-w-sm truncate" title={row.description}>{row.description}</TableCell>
                  <TableCell isNumeric className="text-ui-fg-base">
                    {row.debit > 0 ? formatDisplayCurrency(row.debit, currencyPrefix) : '—'}
                  </TableCell>
                  <TableCell isNumeric className="text-ui-fg-base">
                    {row.credit > 0 ? formatDisplayCurrency(row.credit, currencyPrefix) : '—'}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
      <PaginationBar flush page={page} pageSize={pageSize} total={total} onPageChange={onPageChange} />
    </Container>
  );
}
