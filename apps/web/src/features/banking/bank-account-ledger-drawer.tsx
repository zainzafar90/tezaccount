import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { DateText } from '../../components/ui/date-text';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { useBankAccountLedger } from './banking.queries';
import { bankVoucherLabel } from './banking-voucher-types';

const LEDGER_PAGE_SIZE = 50;

export interface BankAccountLedgerDrawerProps {
  bankAccountId: string | null;
  currencyPrefix: string;
  onClose: () => void;
}

export function BankAccountLedgerDrawer({
  bankAccountId,
  currencyPrefix,
  onClose,
}: BankAccountLedgerDrawerProps) {
  const { t } = useTranslation(['banking', 'common']);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(0);
  const query = useBankAccountLedger(bankAccountId, fromDate || undefined, toDate || undefined, {
    limit: LEDGER_PAGE_SIZE,
    offset: page * LEDGER_PAGE_SIZE,
  });
  const data = query.data;

  function handleFromDate(next: string) {
    setFromDate(next);
    setPage(0);
  }

  function handleToDate(next: string) {
    setToDate(next);
    setPage(0);
  }

  const acctNoSuffix = data?.account.bankAccountNo ? ` · ${data.account.bankAccountNo}` : '';
  const ccyLabel = data?.account.currencyCode && data.account.currencyCode !== 'PKR' ? data.account.currencyCode : '';
  const baseSubtitle = data?.account.bankName ? `${data.account.bankName}${acctNoSuffix}` : '';
  const ledgerSubtitle = [baseSubtitle, ccyLabel].filter(Boolean).join(' · ') || undefined;
  const displayPrefix = ccyLabel || currencyPrefix;

  return (
    <SheetDialog
      isOpen={Boolean(bankAccountId)}
      title={data ? t('banking:ledger.title', { name: data.account.name }) : t('banking:ledger.titleDefault')}
      subtitle={ledgerSubtitle}
      size="2xl"
      layout="fill"
      onClose={onClose}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <div className="grid shrink-0 grid-cols-2 gap-3">
          <Input id="bl-from" type="date" label={t('banking:ledger.fromDate')} value={fromDate} onChange={(e) => handleFromDate(e.target.value)} />
          <Input id="bl-to" type="date" label={t('banking:ledger.toDate')} value={toDate} onChange={(e) => handleToDate(e.target.value)} />
        </div>

        {query.isPending && (
          <p className="py-8 text-center text-sm text-ui-fg-muted">{t('banking:ledger.loading')}</p>
        )}

        {data && (
          <>
            <div className="grid shrink-0 grid-cols-2 gap-3 rounded-lg bg-ui-bg-subtle p-3 text-sm shadow-borders-base">
              <div>
                <p className="text-ui-fg-subtle">{t('banking:ledger.opening')}</p>
                <p className="mt-0.5 font-mono-num font-semibold text-ui-fg-base">
                  {formatDisplayCurrency(data.openingBalance, displayPrefix)}
                </p>
              </div>
              <div className="text-end">
                <p className="text-ui-fg-subtle">{t('banking:ledger.closing')}</p>
                <p className="mt-0.5 font-mono-num font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatDisplayCurrency(data.closingBalance, displayPrefix)}
                </p>
              </div>
            </div>

            <p className="font-mono-num text-sm text-ui-fg-subtle">
              {t('banking:ledger.totals', {
                moneyIn: formatDisplayCurrency(data.totalMoneyIn, displayPrefix),
                moneyOut: formatDisplayCurrency(data.totalMoneyOut, displayPrefix),
                ending: formatDisplayCurrency(data.endingBalance, displayPrefix),
              })}
            </p>

            <TableContainer stickyHeader>
              <Table>
                <TableHead>
                  <tr>
                    <TableHeaderCell className="w-32">{t('common:fields.date')}</TableHeaderCell>
                    <TableHeaderCell className="w-80">{t('banking:columns.typeRef')}</TableHeaderCell>
                    <TableHeaderCell className="max-w-0 min-w-48">{t('common:fields.description')}</TableHeaderCell>
                    <TableHeaderCell align="end" className="w-36">{t('banking:columns.moneyIn')}</TableHeaderCell>
                    <TableHeaderCell align="end" className="w-36">{t('banking:columns.moneyOut')}</TableHeaderCell>
                    <TableHeaderCell align="end" className="w-40">{t('common:fields.balance')}</TableHeaderCell>
                  </tr>
                </TableHead>
                <TableBody>
                  {data.rows.length === 0 && <TableEmptyRow colSpan={6}>{t('banking:ledger.empty')}</TableEmptyRow>}
                  {data.rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="w-32 font-mono-num whitespace-nowrap"><DateText value={row.entryDate} /></TableCell>
                      <TableCell className="w-80">
                        <div className="max-w-64 truncate" title={row.voucherNo}>
                          <span className="font-medium text-ui-fg-base">{bankVoucherLabel((key) => t(`banking:${key}`), row.voucherType, row.typeLabel)}</span>
                          <span className="ms-1.5 font-mono-num text-ui-fg-muted">{row.voucherNo}</span>
                        </div>
                      </TableCell>
                      <TableCell className="max-w-0 min-w-48">
                        <div className="truncate" title={row.description}>{row.description}</div>
                      </TableCell>
                      <TableCell isNumeric className={row.moneyIn > 0 ? 'w-36 text-emerald-600 dark:text-emerald-400' : 'w-36 text-ui-fg-muted'}>
                        {row.moneyIn > 0 ? formatDisplayCurrency(row.moneyIn, displayPrefix) : '—'}
                      </TableCell>
                      <TableCell isNumeric className={row.moneyOut > 0 ? 'w-36 text-rose-600 dark:text-rose-400' : 'w-36 text-ui-fg-muted'}>
                        {row.moneyOut > 0 ? formatDisplayCurrency(row.moneyOut, displayPrefix) : '—'}
                      </TableCell>
                      <TableCell isNumeric className="w-40 font-medium text-ui-fg-base">
                        {formatDisplayCurrency(row.runningBalance, displayPrefix)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>

            <PaginationBar page={page} pageSize={LEDGER_PAGE_SIZE} total={data.totalRows} onPageChange={setPage} />
          </>
        )}
      </div>
    </SheetDialog>
  );
}
