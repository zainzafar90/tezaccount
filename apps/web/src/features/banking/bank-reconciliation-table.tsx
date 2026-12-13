import { useTranslation } from 'react-i18next';
import { reconciliationMoney } from './reconciliation-amounts';
import { formatDisplayDate } from '../../app/format-date';
import { DateText, useDateFormat } from '../../components/ui/date-text';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { BankReconciliationWorkspaceDto } from './banking.types';
import { bankVoucherLabel } from './banking-voucher-types';

export interface BankReconciliationTableProps {
  digits: number;
  filtered: boolean;
  lines: BankReconciliationWorkspaceDto['unreconciledLines'];
  selectedIds: string[];
  statementDate: string;
  currencyPrefix: string;
  onToggleLine: (id: string) => void;
  onToggleAll: () => void;
}

export function BankReconciliationTable({
  digits, lines, filtered,
  selectedIds,
  statementDate,
  currencyPrefix,
  onToggleLine,
  onToggleAll,
}: BankReconciliationTableProps) {
  const { t } = useTranslation(['banking', 'common']);
  const dateFormat = useDateFormat();
  const selectedSet = new Set(selectedIds);

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <TableHeaderCell align="center" className="w-14">
              <input
                type="checkbox"
                disabled={!lines.length}
                aria-label={t('banking:reconcile.allVisible')}
                checked={lines.length > 0 && selectedIds.length === lines.length}
                onChange={onToggleAll}
                className="size-4 cursor-pointer accent-emerald-600 align-middle"
              />
            </TableHeaderCell>
            <TableHeaderCell className="w-32">{t('common:fields.date')}</TableHeaderCell>
            <TableHeaderCell className="w-80">{t('banking:columns.typeNumber')}</TableHeaderCell>
            <TableHeaderCell className="max-w-0 min-w-48">{t('common:fields.description')}</TableHeaderCell>
            <TableHeaderCell align="end" className="w-40">{t('banking:columns.moneyIn')}</TableHeaderCell>
            <TableHeaderCell align="end" className="w-44">{t('banking:columns.moneyOut')}</TableHeaderCell>
          </tr>
        </TableHead>
        <TableBody>
          {lines.length === 0 && (
            <TableEmptyRow colSpan={6}>
              {filtered ? t('banking:reconcile.noMatch') : t('banking:reconcile.allReconciled', { date: formatDisplayDate(statementDate, dateFormat) })}
            </TableEmptyRow>
          )}
          {lines.map((line) => (
            <TableRow key={line.id} isSelected={selectedSet.has(line.id)}>
              <TableCell align="center" className="w-14">
                <input
                  type="checkbox"
                  aria-label={line.voucherNo}
                  checked={selectedSet.has(line.id)}
                  onChange={() => onToggleLine(line.id)}
                  className="size-4 cursor-pointer accent-emerald-600 align-middle"
                />
              </TableCell>
              <TableCell className="w-32 font-mono-num whitespace-nowrap"><DateText value={line.entryDate} /></TableCell>
              <TableCell className="w-80">
                <div className="max-w-64 truncate" title={line.voucherNo}>
                  <span className="font-medium text-ui-fg-base">{bankVoucherLabel((key) => t(`banking:${key}`), line.voucherType, line.typeLabel)}</span>
                  <span className="ms-1.5 font-mono-num text-ui-fg-muted">{line.voucherNo}</span>
                </div>
              </TableCell>
              <TableCell className="max-w-0 min-w-48">
                <div className="truncate" title={line.description}>{line.description}</div>
              </TableCell>
              <TableCell isNumeric className={line.moneyIn > 0 ? 'w-40 text-emerald-600 dark:text-emerald-400' : 'w-40 text-ui-fg-muted'}>
                {line.moneyIn > 0 ? reconciliationMoney(BigInt(line.moneyInMinor), currencyPrefix, digits) : '—'}
              </TableCell>
              <TableCell isNumeric className={line.moneyOut > 0 ? 'w-44 text-rose-600 dark:text-rose-400' : 'w-44 text-ui-fg-muted'}>
                {line.moneyOut > 0 ? reconciliationMoney(BigInt(line.moneyOutMinor), currencyPrefix, digits) : '—'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
