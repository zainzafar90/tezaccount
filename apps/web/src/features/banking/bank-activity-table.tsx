import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { DateText } from '../../components/ui/date-text';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { BankActivityRowDto } from './banking.types';
import { voucherTypeKey } from './banking-voucher-types';

export const BANK_ACTIVITY_PAGE_SIZE = 25;

export interface BankActivityTableProps {
  rows: BankActivityRowDto[];
  currencyPrefix: string;
  page: number;
  onPageChange: (page: number) => void;
}

interface MoneyCellProps {
  primary: number;
  base: number;
  prefix: string;
  currencyPrefix: string;
  showBase: boolean;
  tone: string;
}

function MoneyCell({ primary, base, prefix, currencyPrefix, showBase, tone }: MoneyCellProps) {
  if (primary <= 0) {
    return <TableCell isNumeric className="w-44 text-ui-fg-muted">—</TableCell>;
  }

  return (
    <TableCell isNumeric className={`w-44 font-medium ${tone}`}>
      <div>{formatDisplayCurrency(primary, showBase ? prefix : currencyPrefix)}</div>
      {showBase && <div className="text-xs font-normal text-ui-fg-muted">{formatDisplayCurrency(base, currencyPrefix)}</div>}
    </TableCell>
  );
}

export function BankActivityTable({ rows, currencyPrefix, page, onPageChange }: BankActivityTableProps) {
  const { t } = useTranslation(['banking', 'common']);
  const pageCount = Math.max(1, Math.ceil(rows.length / BANK_ACTIVITY_PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = rows.slice(safePage * BANK_ACTIVITY_PAGE_SIZE, (safePage + 1) * BANK_ACTIVITY_PAGE_SIZE);

  return (
    <>
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="w-32">{t('common:fields.date')}</TableHeaderCell>
              <TableHeaderCell className="w-48">{t('common:fields.account')}</TableHeaderCell>
              <TableHeaderCell className="w-80">{t('banking:columns.typeNumber')}</TableHeaderCell>
              <TableHeaderCell className="max-w-0 min-w-48">{t('common:fields.description')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-44">{t('banking:columns.moneyIn')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-44">{t('banking:columns.moneyOut')}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {pageRows.length === 0 && <TableEmptyRow colSpan={6}>{t('banking:activity.empty')}</TableEmptyRow>}
            {pageRows.map((row) => {
              const typeKey = voucherTypeKey(row.voucherType);
              const isForeign = Boolean(row.currencyCode && row.currencyCode !== 'PKR');
              const rowPrefix = isForeign ? (row.currencyCode ?? currencyPrefix) : currencyPrefix;
              const inTxn = isForeign ? (row.moneyInTxn ?? 0) : 0;
              const outTxn = isForeign ? (row.moneyOutTxn ?? 0) : 0;

              return (
                <TableRow key={row.id}>
                  <TableCell className="w-32 font-mono-num whitespace-nowrap"><DateText value={row.entryDate} /></TableCell>
                  <TableCell className="w-48 font-medium text-ui-fg-base">
                    <div className="max-w-36 truncate" title={row.bankAccountName}>{row.bankAccountName}</div>
                  </TableCell>
                  <TableCell className="w-80">
                    <div className="max-w-64 truncate" title={row.voucherNo}>
                      <span className="font-medium text-ui-fg-base">{typeKey ? t(`banking:${typeKey}`) : row.typeLabel}</span>
                      <span className="ms-1.5 font-mono-num text-ui-fg-muted">{row.voucherNo}</span>
                    </div>
                  </TableCell>
                  <TableCell className="max-w-0 min-w-48">
                    <div className="truncate" title={row.description}>{row.description}</div>
                  </TableCell>
                  <MoneyCell
                    primary={inTxn > 0 ? inTxn : row.moneyIn} base={row.moneyIn} prefix={rowPrefix} currencyPrefix={currencyPrefix}
                    showBase={inTxn > 0 && row.moneyIn > 0} tone="text-emerald-600 dark:text-emerald-400"
                  />
                  <MoneyCell
                    primary={outTxn > 0 ? outTxn : row.moneyOut} base={row.moneyOut} prefix={rowPrefix} currencyPrefix={currencyPrefix}
                    showBase={outTxn > 0 && row.moneyOut > 0} tone="text-rose-600 dark:text-rose-400"
                  />
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
      <PaginationBar flush page={safePage} pageSize={BANK_ACTIVITY_PAGE_SIZE} total={rows.length} onPageChange={onPageChange} />
    </>
  );
}
