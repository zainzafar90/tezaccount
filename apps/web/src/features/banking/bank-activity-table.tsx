import type { ParseKeys } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { cn } from '../../components/ui/cn';
import { DateText } from '../../components/ui/date-text';
import { PaginationBar } from '../../components/ui/pagination-bar';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { BankActivityRowDto, BankLineDto } from './banking.types';

const PAGE_SIZE = 25;

const VOUCHER_TYPE_KEYS: Record<string, ParseKeys<'banking'>> = {
  SR: 'voucherTypes.SR',
  RSR: 'voucherTypes.RSR',
  VP: 'voucherTypes.VP',
  VPW: 'voucherTypes.VP',
  EP: 'voucherTypes.EP',
  ER: 'voucherTypes.ER',
  TRI: 'voucherTypes.TR',
  TRO: 'voucherTypes.TR',
  CN: 'voucherTypes.CN',
  JN: 'voucherTypes.JN',
  CLM: 'voucherTypes.CLM',
};

export const IN_TONE = 'text-emerald-600 dark:text-emerald-400';
export const OUT_TONE = 'text-rose-600 dark:text-rose-400';

export interface BankColumn<R> {
  header: ReactNode;
  width: string;
  align?: 'center' | 'end';
  className?: string | ((row: R) => string);
  cell: (row: R) => ReactNode;
}

interface BankTableProps<R> {
  rows: R[];
  columns: Array<BankColumn<R>>;
  empty: ReactNode;
  stickyHeader?: boolean;
  isSelected?: (row: R) => boolean;
  actions?: (row: R) => ReactNode;
}

export function BankTable<R extends { id: string }>({ rows, columns, empty, stickyHeader, isSelected, actions }: BankTableProps<R>) {
  const span = columns.length + (actions ? 1 : 0);

  return (
    <TableContainer flush={!stickyHeader} stickyHeader={stickyHeader}>
      <Table>
        <TableHead>
          <tr>
            {columns.map((c, i) => (
              <TableHeaderCell key={i} align={c.align} className={c.width}>{c.header}</TableHeaderCell>
            ))}
            {actions && <TableActionsHeaderCell />}
          </tr>
        </TableHead>
        <TableBody>
          {rows.length === 0 && <TableEmptyRow colSpan={span}>{empty}</TableEmptyRow>}
          {rows.map((row) => (
            <TableRow key={row.id} isSelected={isSelected?.(row)}>
              {columns.map((c, i) => (
                <TableCell key={i} align={c.align === 'center' ? 'center' : undefined} isNumeric={c.align === 'end'} className={cn(c.width, typeof c.className === 'function' ? c.className(row) : c.className)}>
                  {c.cell(row)}
                </TableCell>
              ))}
              {actions && <TableActionsCell>{actions(row)}</TableActionsCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

function VoucherLabel({ row }: { row: BankLineDto }) {
  const { t } = useTranslation('banking');
  const key = VOUCHER_TYPE_KEYS[row.voucherType];

  return (
    <div className="max-w-64 truncate" title={row.voucherNo}>
      <span className="font-medium text-ui-fg-base">{key ? t(key) : row.typeLabel}</span>
      <span className="ms-1.5 font-mono-num text-ui-fg-muted">{row.voucherNo}</span>
    </div>
  );
}

export function dateColumn(header: string): BankColumn<BankLineDto> {
  return { header, width: 'w-32', className: 'font-mono-num whitespace-nowrap', cell: (r) => <DateText value={r.entryDate} /> };
}

export function voucherColumn(header: string): BankColumn<BankLineDto> {
  return { header, width: 'w-80', cell: (r) => <VoucherLabel row={r} /> };
}

export function descriptionColumn(header: string): BankColumn<BankLineDto> {
  return { header, width: 'max-w-0 min-w-48', cell: (r) => <div className="truncate" title={r.description}>{r.description}</div> };
}

export function flowColumn<R>(header: string, width: string, tone: string, amount: (r: R) => number, text: (r: R) => ReactNode): BankColumn<R> {
  return {
    header,
    width,
    align: 'end',
    className: (r) => (amount(r) > 0 ? tone : 'text-ui-fg-muted'),
    cell: (r) => (amount(r) > 0 ? text(r) : '—'),
  };
}

function activitySide(row: BankActivityRowDto, currencyPrefix: string, side: 'In' | 'Out') {
  const foreign = Boolean(row.currencyCode && row.currencyCode !== 'PKR');
  const txn = foreign ? (row[`money${side}Txn`] ?? 0) : 0;
  const base = row[`money${side}`];
  const showBase = txn > 0 && base > 0;

  return { primary: txn > 0 ? txn : base, base, showBase, prefix: showBase ? (row.currencyCode ?? currencyPrefix) : currencyPrefix };
}

function activityColumn(header: string, tone: string, side: 'In' | 'Out', currencyPrefix: string): BankColumn<BankActivityRowDto> {
  return flowColumn(
    header,
    'w-44',
    `font-medium ${tone}`,
    (r) => activitySide(r, currencyPrefix, side).primary,
    (r) => {
      const { primary, base, showBase, prefix } = activitySide(r, currencyPrefix, side);

      return (
        <>
          <div>{formatDisplayCurrency(primary, prefix)}</div>
          {showBase && <div className="text-xs font-normal text-ui-fg-muted">{formatDisplayCurrency(base, currencyPrefix)}</div>}
        </>
      );
    }
  );
}

export function BankActivityTable({ rows, currencyPrefix, page, onPageChange }: {
  rows: BankActivityRowDto[];
  currencyPrefix: string;
  page: number;
  onPageChange: (page: number) => void;
}) {
  const { t } = useTranslation(['banking', 'common']);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const columns: Array<BankColumn<BankActivityRowDto>> = [
    dateColumn(t('common:fields.date')),
    {
      header: t('common:fields.account'),
      width: 'w-48',
      className: 'font-medium text-ui-fg-base',
      cell: (r) => <div className="max-w-36 truncate" title={r.bankAccountName}>{r.bankAccountName}</div>,
    },
    voucherColumn(t('banking:columns.typeNumber')),
    descriptionColumn(t('common:fields.description')),
    activityColumn(t('banking:columns.moneyIn'), IN_TONE, 'In', currencyPrefix),
    activityColumn(t('banking:columns.moneyOut'), OUT_TONE, 'Out', currencyPrefix),
  ];

  return (
    <>
      <BankTable
        rows={rows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)}
        columns={columns}
        empty={t('banking:activity.empty')}
      />
      <PaginationBar flush page={safePage} pageSize={PAGE_SIZE} total={rows.length} onPageChange={onPageChange} />
    </>
  );
}
