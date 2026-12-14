import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { AccountingBasis, AccountingStatementsResponse, ClearingLogItem } from './accounting.types';

type StatementKey = ParseKeys<['accounting', 'common']>;

const FOOT_CELL = 'h-12 px-4 py-2 text-end font-mono-num whitespace-nowrap last:pe-6';
const POSITIVE = 'text-emerald-600 dark:text-emerald-400';

const REASON_KEYS: Record<string, StatementKey> = {
  void_reversal: 'clearing.reasons.voidReversal',
  shared_till_supplier_payout: 'clearing.reasons.sharedTillSupplierPayout',
  supplier_credit_cross_offset: 'clearing.reasons.supplierCreditCrossOffset',
  receipt_refund_clearing: 'clearing.reasons.receiptRefundClearing',
  sales_credit_refund_clearing: 'clearing.reasons.salesCreditRefundClearing',
  contra_cross_unit_offset: 'clearing.reasons.contraCrossUnitOffset',
  shared_till_collection: 'clearing.reasons.sharedTillCollection',
  credit_offset_reclass: 'clearing.reasons.creditOffsetReclass',
  claim_refund_clearing: 'clearing.reasons.claimRefundClearing',
  late_claim_cross_offset: 'clearing.reasons.lateClaimCrossOffset',
};

interface StatementRow {
  label: string;
  value: number;
  valueClass: string;
  rowClass?: string;
  strong?: boolean;
}

export function TrialBalanceTable({ basis, trialBalance }: { basis: AccountingBasis; trialBalance: AccountingStatementsResponse['trialBalance'] }) {
  const { t } = useTranslation(['accounting', 'common']);
  const { currencyPrefix } = useLocale();
  const money = (value: number) => formatDisplayCurrency(value, currencyPrefix);

  return (
    <Container className="min-w-0 lg:col-span-7">
      <ContainerHeader
        title={t('trial.title', { basis: t(`page.${basis}`) })}
        actions={
          <span className="font-mono-num text-sm text-ui-fg-subtle">
            {t('trial.totals', { debit: money(trialBalance.totalClosingDebit), credit: money(trialBalance.totalClosingCredit) })}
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
                <TableCell isNumeric className="text-ui-fg-base">{row.netDebit > 0 ? money(row.netDebit) : '—'}</TableCell>
                <TableCell isNumeric className="text-ui-fg-base">{row.netCredit > 0 ? money(row.netCredit) : '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <tfoot className="border-t border-ui-border-base font-medium text-ui-fg-base">
            <tr>
              <td colSpan={2} className="h-12 px-4 py-2 ps-6">{t('common:fields.total')}</td>
              <td className={FOOT_CELL}>{money(trialBalance.totalClosingDebit)}</td>
              <td className={FOOT_CELL}>{money(trialBalance.totalClosingCredit)}</td>
            </tr>
          </tfoot>
        </Table>
      </TableContainer>
    </Container>
  );
}

export function ProfitLossPanel({ basis, profitAndLoss }: { basis: AccountingBasis; profitAndLoss: AccountingStatementsResponse['profitAndLoss'] }) {
  const { t } = useTranslation('accounting');
  const { currencyPrefix } = useLocale();
  const rows: StatementRow[] = [
    { label: t('profitLoss.netRevenue'), value: profitAndLoss.revenue, valueClass: 'font-medium text-ui-fg-base' },
    { label: t('profitLoss.cogs'), value: -profitAndLoss.costOfSales, valueClass: 'text-rose-600 dark:text-rose-400' },
    { label: t('profitLoss.grossProfit'), value: profitAndLoss.grossProfit, valueClass: POSITIVE, rowClass: 'border-t border-ui-border-base pt-2 font-medium', strong: true },
    { label: t('profitLoss.opex'), value: -profitAndLoss.operatingExpenses, valueClass: 'text-ui-fg-subtle' },
    { label: t('profitLoss.netProfit'), value: profitAndLoss.netProfit, valueClass: POSITIVE, rowClass: 'border-t border-ui-border-strong pt-2.5 text-base font-medium', strong: true },
  ];

  return (
    <Container>
      <ContainerHeader title={t('profitLoss.title', { basis: t(`page.${basis}`) })} />
      <ContainerSection className="space-y-2 text-sm">
        {rows.map((row) => (
          <div key={row.label} className={cn('flex justify-between gap-4', row.rowClass)}>
            <span className={row.strong ? 'text-ui-fg-base' : 'text-ui-fg-subtle'}>{row.label}</span>
            <span className={cn('font-mono-num', row.valueClass)}>{formatDisplayCurrency(row.value, currencyPrefix)}</span>
          </div>
        ))}
      </ContainerSection>
    </Container>
  );
}

export function ClearingLogPanel({ clearings }: { clearings: ClearingLogItem[] }) {
  const { t } = useTranslation(['accounting', 'common']);
  const { currencyPrefix } = useLocale();

  return (
    <Container>
      <ContainerHeader title={t('clearing.title', { count: clearings.length })} />
      {clearings.length === 0 ? (
        <p className="px-6 py-8 text-center text-sm text-ui-fg-muted">{t('clearing.empty')}</p>
      ) : (
        <ul className="max-h-64 divide-y divide-ui-border-base overflow-y-auto text-sm">
          {clearings.map((entry) => {
            const reasonKey = REASON_KEYS[entry.reason];
            const route = `${entry.fromLabel} → ${entry.toUnitName}`;
            const detail = `${entry.reference} · ${reasonKey ? t(reasonKey) : entry.reason.replace(/_/g, ' ')}`;

            return (
              <li key={entry.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
                <div className="min-w-0">
                  <p title={route} className="truncate font-medium text-ui-fg-base">{route}</p>
                  <p title={detail} className="truncate text-xs text-ui-fg-muted">
                    <DateText value={entry.date} /> · {detail}
                  </p>
                </div>
                <span dir="ltr" className={cn('shrink-0 font-mono-num font-medium', POSITIVE)}>
                  {formatDisplayCurrency(entry.amount, currencyPrefix)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Container>
  );
}
