import { FileText, Pencil, Receipt } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Money } from '../../components/ui/money';
import { RowActionMenu, type RowAction } from '../../components/ui/row-action-menu';
import { SortableHeader, type SortableHeaderProps } from '../../components/ui/sortable-header';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { PartyContact } from '../masters/directory-filters';
import type { SalesCustomersResponse } from './sales-activity.api';

export interface SalesCustomersTableProps {
  customers: SalesCustomersResponse['customers'];
  sort: Pick<SortableHeaderProps, 'activeSortBy' | 'activeSortDir' | 'onSort'>;
  pending: boolean;
  review: boolean;
  cardAction: (id: string, code: string) => RowAction | null;
  onEdit: (id: string) => void;
  onStatement: (id: string) => void;
  onReceipt: (id: string) => void;
}

const HEADER = 'h-10 px-4 first:ps-6';

export function SalesCustomersTable({
  customers, sort, pending, review, cardAction, onEdit, onStatement, onReceipt,
}: SalesCustomersTableProps) {
  const { t } = useTranslation(['sales', 'common']);
  const { currencyPrefix } = useLocale();

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <SortableHeader {...sort} className={HEADER + ' w-32'} label={t('customers.columns.accountNo')} sortKey="code" />
            <SortableHeader {...sort} className={HEADER + ' min-w-56'} label={t('common:fields.customer')} sortKey="name" />
            <SortableHeader {...sort} className={HEADER + ' w-60'} label={t('common:fields.phone')} sortKey="phone" />
            <SortableHeader {...sort} className={HEADER + ' w-36'} label={t('customers.columns.creditLimit')} sortKey="creditLimit" align="end" />
            <SortableHeader {...sort} className={HEADER + ' w-44'} label={t('common:fields.balance')} sortKey="balance" align="end" />
            <SortableHeader {...sort} className={HEADER + ' w-32'} label={t('common:fields.status')} sortKey="status" />
            <TableActionsHeaderCell />
          </tr>
        </TableHead>
        <TableBody aria-busy={pending}>
          {pending && <TableEmptyRow colSpan={7}><span role="status">{t('customers.loading')}</span></TableEmptyRow>}
          {!pending && customers.length === 0 && <TableEmptyRow colSpan={7}>{t('customers.empty')}</TableEmptyRow>}
          {!pending && customers.map((c) => (
            <TableRow key={c.id}>
              <TableCell className="font-mono-num text-ui-fg-muted">{c.accountNumber}</TableCell>
              <TableCell>
                <button
                  type="button"
                  onClick={() => onStatement(c.id)}
                  className="max-w-64 cursor-pointer truncate font-medium text-ui-fg-base hover:text-ui-fg-interactive hover:underline"
                  title={c.name}
                >
                  {c.name}
                </button>
                <p className="text-xs text-ui-fg-muted">{t('customers.term', { count: c.termDays })}</p>
              </TableCell>
              <TableCell>
                <div className="w-52 [&_p]:truncate"><PartyContact party={c} /></div>
              </TableCell>
              <TableCell isNumeric>
                {c.creditLimit > 0 ? formatDisplayCurrency(c.creditLimit, currencyPrefix) : '—'}
              </TableCell>
              <TableCell isNumeric>
                <Money amount={c.openBalance} prefix={currencyPrefix} mode="party" />
              </TableCell>
              <TableCell><StatusBadge status={c.status} /></TableCell>
              <TableActionsCell>
                <RowActionMenu
                  groups={[
                    [
                      { label: t('customers.statement'), icon: <FileText />, onClick: () => onStatement(c.id) },
                      cardAction(c.id, c.accountNumber),
                      { label: t('invoices.recordReceipt'), icon: <Receipt />, disabled: review, onClick: () => onReceipt(c.id) },
                    ],
                    [{ label: t('common:actions.edit'), icon: <Pencil />, disabled: review, onClick: () => onEdit(c.id) }],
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
