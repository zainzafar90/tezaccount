import { Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { cn } from '../../components/ui/cn';
import { RowActionMenu } from '../../components/ui/row-action-menu';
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
import { categoryLabel } from './accounting-labels';
import type { CoaAccountDto } from './accounts.api';

export interface CoaAccountsTableProps {
  rows: CoaAccountDto[];
  onEdit: (account: CoaAccountDto) => void;
}

export function CoaAccountsTable({ rows, onEdit }: CoaAccountsTableProps) {
  const { t } = useTranslation(['accounting', 'common']);
  const { currencyPrefix } = useLocale();

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <TableHeaderCell className="w-28">{t('common:fields.code')}</TableHeaderCell>
            <TableHeaderCell className="min-w-64">{t('coa.columns.accountSection')}</TableHeaderCell>
            <TableHeaderCell className="min-w-52">{t('coa.columns.typeFlags')}</TableHeaderCell>
            <TableHeaderCell align="end" className="w-40">{t('coa.columns.liveBalance')}</TableHeaderCell>
            <TableActionsHeaderCell />
          </tr>
        </TableHead>
        <TableBody>
          {rows.length === 0 && <TableEmptyRow colSpan={5}>{t('coa.empty')}</TableEmptyRow>}
          {rows.map((acct) => {
            const inactive = acct.status === 'inactive';
            const section = `${acct.sectionCode} · ${acct.sectionName}${acct.bankName ? ` · ${acct.bankName}` : ''}`;

            return (
              <TableRow key={acct.id}>
                <TableCell className="font-mono-num font-medium text-ui-fg-base">{acct.code}</TableCell>
                <TableCell className="max-w-96">
                  <p title={acct.name} className={cn('truncate font-medium', inactive ? 'text-ui-fg-muted' : 'text-ui-fg-base')}>
                    {acct.name}
                  </p>
                  <p title={section} className="truncate text-xs text-ui-fg-muted">{section}</p>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    <Badge color="zinc">{categoryLabel(t, acct.category)}</Badge>
                    {acct.isBankOrCash && <Badge color="emerald">{t('coa.bankCash')}</Badge>}
                    {acct.isControlAccount && <Badge color="sky">{t('coa.control')}</Badge>}
                    {inactive && <Badge color="rose">{t('coa.inactive')}</Badge>}
                  </div>
                </TableCell>
                <TableCell isNumeric className={cn('font-medium', acct.balance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-ui-fg-base')}>
                  {formatDisplayCurrency(acct.balance, currencyPrefix)}
                </TableCell>
                <TableActionsCell>
                  <RowActionMenu groups={[[{ label: t('common:actions.edit'), icon: <Pencil />, onClick: () => onEdit(acct) }]]} />
                </TableActionsCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
