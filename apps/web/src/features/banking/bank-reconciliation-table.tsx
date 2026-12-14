import { formatMinor, toMinor } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { formatDisplayDate } from '../../app/format-date';
import { useDateFormat } from '../../components/ui/date-text';
import { BankTable, IN_TONE, OUT_TONE, dateColumn, descriptionColumn, flowColumn, voucherColumn, type BankColumn } from './bank-activity-table';
import type { BankReconciliationWorkspaceDto } from './banking.types';

export function reconciliationAmounts(
  priorMinor: string,
  selected: Array<{ netMinor: string }>,
  statement: string,
  digits: number
) {
  const cleared = selected.reduce((sum, line) => sum + BigInt(line.netMinor), BigInt(priorMinor));
  const raw = statement.trim();
  const valid = /^-?\d+(?:\.\d{1,3})?$/.test(raw) && (raw.split('.')[1]?.length ?? 0) <= digits;
  const balance = valid ? toMinor(raw, digits) : null;

  return { cleared, balance, difference: balance === null ? null : balance - cleared };
}

export function reconciliationMoney(amount: bigint | null, prefix: string, digits: number) {
  if (amount === null) {
    return '—';
  }

  if (!digits) {
    return (prefix + ' ' + amount.toLocaleString('en-PK')).trim();
  }

  return formatMinor(amount, prefix.trim(), digits).trim();
}

type Line = BankReconciliationWorkspaceDto['unreconciledLines'][number];

export function BankReconciliationTable({ digits, lines, filtered, selectedIds, statementDate, currencyPrefix, onToggleLine, onToggleAll }: {
  digits: number;
  filtered: boolean;
  lines: Line[];
  selectedIds: string[];
  statementDate: string;
  currencyPrefix: string;
  onToggleLine: (id: string) => void;
  onToggleAll: () => void;
}) {
  const { t } = useTranslation(['banking', 'common']);
  const dateFormat = useDateFormat();
  const selectedSet = new Set(selectedIds);
  const checkbox = 'size-4 cursor-pointer accent-emerald-600 align-middle';
  const money = (minor: string) => reconciliationMoney(BigInt(minor), currencyPrefix, digits);
  const columns: Array<BankColumn<Line>> = [
    {
      header: (
        <input
          type="checkbox"
          disabled={!lines.length}
          aria-label={t('banking:reconcile.allVisible')}
          checked={lines.length > 0 && selectedIds.length === lines.length}
          onChange={onToggleAll}
          className={checkbox}
        />
      ),
      width: 'w-14',
      align: 'center',
      cell: (line) => (
        <input type="checkbox" aria-label={line.voucherNo} checked={selectedSet.has(line.id)} onChange={() => onToggleLine(line.id)} className={checkbox} />
      ),
    },
    dateColumn(t('common:fields.date')),
    voucherColumn(t('banking:columns.typeNumber')),
    descriptionColumn(t('common:fields.description')),
    flowColumn(t('banking:columns.moneyIn'), 'w-40', IN_TONE, (l) => l.moneyIn, (l) => money(l.moneyInMinor)),
    flowColumn(t('banking:columns.moneyOut'), 'w-44', OUT_TONE, (l) => l.moneyOut, (l) => money(l.moneyOutMinor)),
  ];

  return (
    <BankTable
      rows={lines}
      columns={columns}
      isSelected={(line) => selectedSet.has(line.id)}
      empty={filtered ? t('banking:reconcile.noMatch') : t('banking:reconcile.allReconciled', { date: formatDisplayDate(statementDate, dateFormat) })}
    />
  );
}
