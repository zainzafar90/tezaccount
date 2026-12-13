import { useTranslation } from 'react-i18next';
import { formatCurrency, formatDisplayCurrency } from '../../app/format-currency';
import { Badge } from '../../components/ui/badge';
import { DateText } from '../../components/ui/date-text';
import {
  Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';

export interface SupplierStatementRowDto {
  date: string;
  docType: string;
  details: string;
  voucherNo: string;
  reference: string;
  notes?: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface SupplierStatementTableProps {
  fromDate: string;
  broughtForward: number;
  rows: SupplierStatementRowDto[];
  hasData: boolean;
  isPending: boolean;
  currencyPrefix: string;
}

export function SupplierStatementTable({
  fromDate,
  broughtForward,
  rows,
  hasData,
  isPending,
  currencyPrefix,
}: SupplierStatementTableProps) {
  const { t } = useTranslation(['purchases', 'common']);

  return (
    <TableContainer stickyHeader>
      <Table>
        <TableHead>
          <tr>
            <TableHeaderCell className="w-28">{t('common:fields.date')}</TableHeaderCell>
            <TableHeaderCell className="w-44">{t('statement.columns.voucher')}</TableHeaderCell>
            <TableHeaderCell className="min-w-56">{t('statement.columns.details')}</TableHeaderCell>
            <TableHeaderCell align="end" className="w-36">{t('statement.columns.debit')}</TableHeaderCell>
            <TableHeaderCell align="end" className="w-36">{t('statement.columns.credit')}</TableHeaderCell>
            <TableHeaderCell align="end" className="w-40">{t('common:fields.balance')}</TableHeaderCell>
          </tr>
        </TableHead>
        <TableBody>
          {isPending && !hasData && <TableEmptyRow colSpan={6}>{t('statement.loadingLines')}</TableEmptyRow>}
          {hasData && (fromDate || broughtForward !== 0) && (
            <TableRow className="bg-ui-bg-subtle">
              <TableCell className="font-mono-num whitespace-nowrap">{fromDate ? <DateText value={fromDate} /> : '—'}</TableCell>
              <TableCell>{t('statement.bf')}</TableCell>
              <TableCell className="font-medium text-ui-fg-base">{t('statement.broughtForward')}</TableCell>
              <TableCell isNumeric className="text-ui-fg-muted">—</TableCell>
              <TableCell isNumeric className="text-ui-fg-muted">—</TableCell>
              <TableCell isNumeric className="font-medium text-ui-fg-base">{formatDisplayCurrency(broughtForward, currencyPrefix)}</TableCell>
            </TableRow>
          )}
          {(!isPending || hasData) && rows.length === 0 && <TableEmptyRow colSpan={6}>{t('statement.empty')}</TableEmptyRow>}
          {rows.map((row, idx) => (
            <TableRow key={`${row.voucherNo}-${idx}`}>
              <TableCell className="font-mono-num whitespace-nowrap"><DateText value={row.date} /></TableCell>
              <TableCell className="whitespace-nowrap">
                <Badge color="zinc" className="me-1.5">{row.docType}</Badge>
                <span className="font-mono-num font-medium text-ui-fg-base">{row.voucherNo}</span>
              </TableCell>
              <TableCell>
                <p className="max-w-80 truncate" title={row.details || row.reference}>{row.details || row.reference || '—'}</p>
                {row.notes && <p className="max-w-80 truncate text-xs text-ui-fg-muted" title={row.notes}>{row.notes}</p>}
              </TableCell>
              <TableCell isNumeric className={row.debit > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-ui-fg-muted'}>
                {row.debit > 0 ? formatCurrency(row.debit, '') : '—'}
              </TableCell>
              <TableCell isNumeric className={row.credit > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-ui-fg-muted'}>
                {row.credit > 0 ? formatCurrency(row.credit, '') : '—'}
              </TableCell>
              <TableCell isNumeric className="font-medium text-ui-fg-base">{formatDisplayCurrency(row.balance, currencyPrefix)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
