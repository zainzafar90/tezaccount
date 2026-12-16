import { useReviewMode } from '../../app/review-mode';
import { Archive, ArchiveRestore, ArrowRightLeft, Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { SortableHeader, type SortDir } from '../../components/ui/sortable-header';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { DirectoryRow } from './masters-directory-rows';
import { useMasterCardPrint } from './use-master-card-print';

export interface MastersDirectoryTableProps {
  rows: DirectoryRow[];
  pending?: boolean;
  isProducts: boolean;
  sortable?: boolean;
  sortBy?: string;
  sortDir?: SortDir;
  onSort?: (key: string) => void;
  currencyPrefix: string;
  onEdit: (row: DirectoryRow) => void;
  onTransfer?: (row: DirectoryRow) => void;
  onToggleStatus: (row: DirectoryRow) => void;
}

const HEADER_CELL = 'h-10 px-4 first:ps-6';

export function MastersDirectoryTable({
  rows, pending, isProducts, sortable = false, sortBy, sortDir = 'asc', onSort, currencyPrefix, onEdit, onTransfer, onToggleStatus,
}: MastersDirectoryTableProps) {
  const review = useReviewMode();
  const { t } = useTranslation(['masters', 'common']);
  const cards = useMasterCardPrint();

  function column({ label, sortKey, className, align = 'start' }: { label: string; sortKey: string; className: string; align?: 'start' | 'end' }) {
    if (sortable && onSort) {
      return (
        <SortableHeader
          label={label} sortKey={sortKey} activeSortBy={sortBy} activeSortDir={sortDir} align={align}
          className={`${HEADER_CELL} ${className}`} onSort={onSort}
        />
      );
    }

    return <TableHeaderCell align={align} className={className}>{label}</TableHeaderCell>;
  }

  function actionGroups(row: DirectoryRow) {
    const archived = row.status !== 'active';

    return [
      [cards.action(row.entity, row.id, row.code)],
      [
        { label: t('common:actions.edit'), icon: <Pencil />, disabled: review, onClick: () => onEdit(row) },
        isProducts && onTransfer && row.entity === 'products' && {
          label: t('masters:table.transfer'), icon: <ArrowRightLeft />, disabled: review, onClick: () => onTransfer(row),
        },
      ],
      [{
        label: archived ? t('masters:table.unarchive') : t('masters:table.archive'),
        icon: archived ? <ArchiveRestore /> : <Archive />,
        disabled: review,
        onClick: () => onToggleStatus(row),
      }],
    ];
  }

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            {column({ label: t('common:fields.code'), sortKey: 'code', className: 'w-40 min-w-36' })}
            {column({ label: t('common:fields.name'), sortKey: 'name', className: 'min-w-56' })}
            {isProducts ? (
              <>
                {column({ label: t('masters:table.category'), sortKey: 'category', className: 'w-44 min-w-36' })}
                {column({ label: t('masters:table.salePrice'), sortKey: 'salePrice', align: 'end', className: 'w-40 min-w-36' })}
                {column({ label: t('masters:table.qtyOnHand'), sortKey: 'stockOnHand', align: 'end', className: 'w-36 min-w-32' })}
              </>
            ) : (
              <TableHeaderCell className="min-w-48">{t('masters:table.details')}</TableHeaderCell>
            )}
            {column({ label: t('common:fields.status'), sortKey: 'status', className: 'w-32 min-w-28' })}
            <TableActionsHeaderCell />
          </tr>
        </TableHead>
        <TableBody>
          {rows.length === 0 && (
            <TableEmptyRow colSpan={isProducts ? 7 : 5}>
              {pending ? t('masters:page.loading') : t('masters:table.empty')}
            </TableEmptyRow>
          )}
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="font-mono-num text-ui-fg-subtle">{row.code}</TableCell>
              <TableCell className="max-w-96">
                <span title={row.name} className="block truncate font-medium text-ui-fg-base">{row.name}</span>
                {row.optionBadges && row.optionBadges.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {row.optionBadges.map((badge) => (
                      <span key={badge} className="rounded bg-ui-tag-neutral-bg px-1.5 py-0.5 text-[11px] font-medium text-ui-fg-subtle">
                        {badge}
                      </span>
                    ))}
                  </div>
                )}
              </TableCell>
              {isProducts ? (
                <>
                  <TableCell className="max-w-56">
                    <span title={row.categoryLabel} className="block truncate">{row.categoryLabel ?? '—'}</span>
                  </TableCell>
                  <TableCell isNumeric className="text-ui-fg-base">{formatDisplayCurrency(row.salePrice ?? 0, currencyPrefix)}</TableCell>
                  <TableCell isNumeric className="font-medium text-ui-fg-base">{row.qtyOnHand ?? 0}</TableCell>
                </>
              ) : (
                <TableCell className="max-w-96">
                  <span title={row.details} className="block truncate">{row.details}</span>
                </TableCell>
              )}
              <TableCell><StatusBadge status={row.status} /></TableCell>
              <TableActionsCell>
                <RowActionMenu groups={actionGroups(row)} />
              </TableActionsCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {cards.preview}
    </TableContainer>
  );
}
