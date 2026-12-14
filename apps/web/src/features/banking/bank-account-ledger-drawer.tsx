import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { BankTable, type BankColumn, IN_TONE, OUT_TONE, dateColumn, descriptionColumn, flowColumn, voucherColumn } from './bank-activity-table';
import { useBankAccountLedger } from './banking.queries';
import type { BankLedgerDto } from './banking.types';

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

  const columns: Array<BankColumn<BankLedgerDto['rows'][number]>> = [
    dateColumn(t('common:fields.date')),
    voucherColumn(t('banking:columns.typeRef')),
    descriptionColumn(t('common:fields.description')),
    flowColumn(t('banking:columns.moneyIn'), 'w-36', IN_TONE, (r) => r.moneyIn, (r) => formatDisplayCurrency(r.moneyIn, displayPrefix)),
    flowColumn(t('banking:columns.moneyOut'), 'w-36', OUT_TONE, (r) => r.moneyOut, (r) => formatDisplayCurrency(r.moneyOut, displayPrefix)),
    {
      header: t('common:fields.balance'),
      width: 'w-40',
      align: 'end',
      className: 'font-medium text-ui-fg-base',
      cell: (r) => formatDisplayCurrency(r.runningBalance, displayPrefix),
    },
  ];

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

            <BankTable
              stickyHeader
              rows={data.rows}
              empty={t('banking:ledger.empty')}
              columns={columns}
            />

            <PaginationBar page={page} pageSize={LEDGER_PAGE_SIZE} total={data.totalRows} onPageChange={setPage} />
          </>
        )}
      </div>
    </SheetDialog>
  );
}
