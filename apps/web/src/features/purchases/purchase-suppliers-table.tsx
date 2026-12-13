import { Banknote, FileText, Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';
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
import type { SupplierDirectory } from '../masters/party-directory.api';

export interface PurchaseSuppliersTableProps {
  suppliers: SupplierDirectory['suppliers'];
  showBalance: boolean;
  sort: Pick<SortableHeaderProps, 'activeSortBy' | 'activeSortDir' | 'onSort'>;
  pending: boolean;
  review: boolean;
  cardAction: (id: string, code: string) => RowAction | null;
  onEdit: (id: string) => void;
  onStatement: (id: string) => void;
  onPay: (id: string) => void;
}

const HEADER = 'h-10 px-4 first:ps-6';

export function PurchaseSuppliersTable({
  suppliers, showBalance, sort, pending, review, cardAction, onEdit, onStatement, onPay,
}: PurchaseSuppliersTableProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const { currencyPrefix } = useLocale();
  const span = showBalance ? 6 : 5;

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <SortableHeader {...sort} className={HEADER + ' w-32'} label={t('suppliers.columns.accountNo')} sortKey="code" />
            <SortableHeader {...sort} className={HEADER + ' min-w-64'} label={t('common:fields.supplier')} sortKey="name" />
            <SortableHeader {...sort} className={HEADER + ' w-60'} label={t('common:fields.phone')} sortKey="phone" />
            {showBalance && <SortableHeader {...sort} className={HEADER + ' w-44'} label={t('suppliers.columns.payableBalance')} sortKey="balance" align="end" />}
            <SortableHeader {...sort} className={HEADER + ' w-32'} label={t('common:fields.status')} sortKey="status" />
            <TableActionsHeaderCell />
          </tr>
        </TableHead>
        <TableBody aria-busy={pending}>
          {pending && <TableEmptyRow colSpan={span}><span role="status">{t('suppliers.loading')}</span></TableEmptyRow>}
          {!pending && suppliers.length === 0 && <TableEmptyRow colSpan={span}>{t('suppliers.empty')}</TableEmptyRow>}
          {!pending && suppliers.map((s) => (
            <TableRow key={s.id}>
              <TableCell className="font-mono-num text-ui-fg-muted">{s.accountNumber}</TableCell>
              <TableCell>
                <button
                  type="button"
                  onClick={() => onStatement(s.id)}
                  className="max-w-64 cursor-pointer truncate font-medium text-ui-fg-base hover:text-ui-fg-interactive hover:underline"
                  title={s.businessName}
                >
                  {s.businessName}
                </button>
                <p className="text-xs text-ui-fg-muted">
                  {t('suppliers.terms', { days: s.termDays, warranty: s.defaultSupplierWarrantyDays ?? 0 })}
                </p>
              </TableCell>
              <TableCell>
                <div className="w-52 [&_p]:truncate"><PartyContact party={s} /></div>
              </TableCell>
              {showBalance && (
                <TableCell isNumeric>
                  <Money amount={s.balanceDue} prefix={currencyPrefix} mode="signed" />
                </TableCell>
              )}
              <TableCell><StatusBadge status={s.status} /></TableCell>
              <TableActionsCell>
                <RowActionMenu
                  groups={[
                    [
                      { label: t('actions.statement'), icon: <FileText />, onClick: () => onStatement(s.id) },
                      cardAction(s.id, s.accountNumber),
                      { label: t('actions.pay'), icon: <Banknote />, disabled: review, onClick: () => onPay(s.id) },
                    ],
                    [{ label: t('common:actions.edit'), icon: <Pencil />, disabled: review, onClick: () => onEdit(s.id) }],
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
