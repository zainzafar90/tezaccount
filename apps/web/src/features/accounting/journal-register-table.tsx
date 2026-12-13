import { Eye, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { DateText } from '../../components/ui/date-text';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table,
  TableActionsCell,
  TableActionsHeaderCell,
  TableBody,
  TableCell,
  TableEmptyRow,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { JournalRegisterDto } from './accounting.api';

export type JournalRegisterRow = JournalRegisterDto['journals'][number];

export interface JournalRegisterTableProps {
  journals: JournalRegisterRow[];
  currencyPrefix: string;
  onView: (entry: JournalRegisterRow) => void;
  onReverse: (entry: JournalRegisterRow) => void;
}

const REVERSIBLE_TYPES = new Set(['JN', 'EP', 'ER', 'TRI', 'TRO']);

function isReversible(entry: JournalRegisterRow): boolean {
  return entry.status === 'posted' && !entry.reversalOfEntryId && REVERSIBLE_TYPES.has(entry.voucherType);
}

export function JournalRegisterTable({ journals, currencyPrefix, onView, onReverse }: JournalRegisterTableProps) {
  const { t } = useTranslation(['accounting', 'common']);

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <TableHeaderCell className="min-w-48">{t('journal.entryNo')}</TableHeaderCell>
            <TableHeaderCell className="w-32">{t('common:fields.date')}</TableHeaderCell>
            <TableHeaderCell className="min-w-56">{t('common:fields.memo')}</TableHeaderCell>
            <TableHeaderCell align="end" className="w-40">{t('common:fields.amount')}</TableHeaderCell>
            <TableHeaderCell className="w-36">{t('common:fields.status')}</TableHeaderCell>
            <TableActionsHeaderCell />
          </tr>
        </TableHead>
        <TableBody>
          {journals.length === 0 && <TableEmptyRow colSpan={6}>{t('journal.empty')}</TableEmptyRow>}
          {journals.map((entry) => (
            <TableRow key={entry.id}>
              <TableCell>
                <button
                  type="button"
                  onClick={() => onView(entry)}
                  className="cursor-pointer rounded-sm font-mono-num font-medium text-ui-fg-base outline-none hover:text-ui-fg-interactive focus-visible:shadow-borders-focus"
                >
                  {entry.voucherNo}
                </button>
              </TableCell>
              <TableCell className="font-mono-num"><DateText value={entry.entryDate} /></TableCell>
              <TableCell className="max-w-sm truncate" title={entry.memo}>{entry.memo}</TableCell>
              <TableCell isNumeric className="text-ui-fg-base">{formatDisplayCurrency(entry.totalDebit, currencyPrefix)}</TableCell>
              <TableCell><StatusBadge status={entry.status} /></TableCell>
              <TableActionsCell>
                <RowActionMenu
                  groups={[
                    [{ label: t('journal.view'), icon: <Eye />, onClick: () => onView(entry) }],
                    [isReversible(entry) && { label: t('journal.reverse'), icon: <RotateCcw />, danger: true, onClick: () => onReverse(entry) }],
                  ]}
                />
              </TableActionsCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
