import {
  formatAllocationModeLabel, formatPaymentModeLabel, formatStatementLine, PAYMENT_MODES,
  type StatementLineItemDto, type SupplierPaymentStatementDetailDto,
} from '@tezaccount/shared';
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
  items?: StatementLineItemDto[];
  paymentDetail?: SupplierPaymentStatementDetailDto;
}

export interface SupplierStatementTableProps {
  fromDate: string;
  broughtForward: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  rows: SupplierStatementRowDto[];
  hasData: boolean;
  isPending: boolean;
  currencyPrefix: string;
  baseCurrency?: string;
}

function PaymentBreakdown({
  detail, currencyPrefix, baseCurrency,
}: { detail: SupplierPaymentStatementDetailDto; currencyPrefix: string; baseCurrency: string }) {
  const { t } = useTranslation(['purchases', 'sales', 'ledger']);
  const knownMode = PAYMENT_MODES.find((m) => m === detail.paymentMode);
  const modeLabel = knownMode ? t(`sales:paymentModes.${knownMode}`) : formatPaymentModeLabel(detail.paymentMode);
  const bankLabel = [detail.bankCode, detail.bankName].filter(Boolean).join(' · ');
  const isForeign = Boolean(detail.currencyCode && detail.currencyCode.toUpperCase() !== baseCurrency);
  const allocLabel = formatAllocationModeLabel(detail.allocationMode);

  return (
    <div className="mt-1 space-y-1 border-s-2 border-emerald-500/30 ps-2 text-xs text-ui-fg-muted">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="font-medium text-ui-fg-subtle">{modeLabel}</span>
        {bankLabel && <span>· {bankLabel}</span>}
        {detail.allocations.length > 0 && <span>· {allocLabel}</span>}
        {detail.whtAmount > 0 && (
          <span className="font-mono-num">
            · {t('statement.cashPaid')} {formatCurrency(detail.cashAmount, '')} + {t('statement.whtDeducted')} {formatCurrency(detail.whtAmount, '')}
          </span>
        )}
        {isForeign && (
          <span className="font-mono-num">
            · {formatDisplayCurrency(detail.cashAmountTxn, detail.currencyCode)} @ {detail.exchangeRate}
          </span>
        )}
        {detail.unallocated > 0 && (
          <Badge color="amber" className="font-mono-num">
            {t('statement.unallocatedAdvance')} {formatDisplayCurrency(detail.unallocated, currencyPrefix)}
          </Badge>
        )}
      </div>
      {detail.allocations.length > 0 && (
        <ul className="space-y-0.5">
          {detail.allocations.map((alloc, i) => (
            <li key={`${alloc.billNumber}-${alloc.unitName}-${i}`} className="flex items-baseline justify-between gap-x-3">
              <span>
                <span className="font-mono-num text-ui-fg-subtle">{alloc.billNumber}</span> · {alloc.unitName}
              </span>
              <span className="shrink-0 font-mono-num tabular-nums">{formatCurrency(alloc.allocated, '')}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SupplierStatementTable({
  fromDate, broughtForward, totalDebit, totalCredit, closingBalance, rows, hasData, isPending, currencyPrefix, baseCurrency,
}: SupplierStatementTableProps) {
  const { t } = useTranslation(['purchases', 'sales', 'common']);
  const orgCurrency = (baseCurrency || 'PKR').toUpperCase();
  const itemLabels = {
    discount: t('sales:statement.itemDiscount'),
    tax: t('sales:statement.itemTax'),
    invoiceCredit: t('sales:statement.invoiceCredit'),
    quantity: t('sales:statement.itemQty'),
    net: t('sales:statement.itemNet'),
  };

  return (
    <TableContainer stickyHeader>
      <Table>
        <TableHead>
          <tr>
            <TableHeaderCell className="w-28">{t('common:fields.date')}</TableHeaderCell>
            <TableHeaderCell className="w-36">{t('statement.columns.voucher')}</TableHeaderCell>
            <TableHeaderCell className="min-w-72">{t('statement.columns.details')}</TableHeaderCell>
            <TableHeaderCell align="end" className="w-28">{t('statement.columns.debit')}</TableHeaderCell>
            <TableHeaderCell align="end" className="w-28">{t('statement.columns.credit')}</TableHeaderCell>
            <TableHeaderCell align="end" className="w-32">{t('common:fields.balance')}</TableHeaderCell>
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
            <TableRow key={`${row.voucherNo}-${idx}`} className="align-top">
              <TableCell className="font-mono-num whitespace-nowrap"><DateText value={row.date} /></TableCell>
              <TableCell className="whitespace-nowrap">
                <Badge color="zinc" className="me-1.5">{row.docType}</Badge>
                <span className="font-mono-num font-medium text-ui-fg-base">{row.voucherNo}</span>
              </TableCell>
              <TableCell className="whitespace-normal">
                <p className="font-medium text-ui-fg-base">{row.details || row.reference || '—'}</p>
                {row.notes && <p className="mt-0.5 text-xs text-ui-fg-muted">{row.notes}</p>}
                {row.paymentDetail && <PaymentBreakdown detail={row.paymentDetail} currencyPrefix={currencyPrefix} baseCurrency={orgCurrency} />}
                {row.items && row.items.length > 0 && (
                  <ul className="mt-1 space-y-0.5 border-s-2 border-ui-border-strong ps-2 text-xs text-ui-fg-muted">
                    {row.items.map((item, iIdx) => (
                      <li key={`${item.productCode}-${iIdx}`} className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <span className="break-words">{item.productName}</span>
                        <bdi dir="ltr" className="font-mono-num tabular-nums">{formatStatementLine(item, itemLabels)}</bdi>
                      </li>
                    ))}
                  </ul>
                )}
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
        {hasData && (
          <tfoot className="sticky bottom-0 z-10 bg-ui-bg-base">
            <tr className="border-t-2 border-ui-border-strong font-bold">
              <td colSpan={3} className="px-4 py-2.5 text-ui-fg-base">{t('sales:statement.periodTotals')}</td>
              <td className="font-mono-num whitespace-nowrap px-4 py-2.5 text-end text-emerald-700 dark:text-emerald-400">
                {formatCurrency(totalDebit, '')}
              </td>
              <td className="font-mono-num whitespace-nowrap px-4 py-2.5 text-end text-rose-600 dark:text-rose-400">
                {formatCurrency(totalCredit, '')}
              </td>
              <td className="font-mono-num whitespace-nowrap px-4 py-2.5 text-end text-ui-fg-base">
                {formatDisplayCurrency(closingBalance, currencyPrefix)}
              </td>
            </tr>
          </tfoot>
        )}
      </Table>
    </TableContainer>
  );
}
