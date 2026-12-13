import { ActionMenu, RowAction } from '../../components/ui/action-menu';
import { useReviewMode } from '../../app/review-mode';
import { ArrowRightLeft, Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { SortableHeader, type SortDir } from '../../components/ui/sortable-header';
import { StatusBadge } from '../../components/ui/status-badge';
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

export function MastersDirectoryTable({
  rows, pending,
  isProducts,
  sortable = false,
  sortBy,
  sortDir = 'asc',
  onSort,
  currencyPrefix,
  onEdit,
  onTransfer,
  onToggleStatus,
}: MastersDirectoryTableProps) {
  const review = useReviewMode();
  const { t } = useTranslation(['masters', 'common']);
  const cards = useMasterCardPrint();

  return (
    <TableContainer>
      <table className="ui-fixed w-full min-w-[1040px] divide-y divide-zinc-950/10 text-sm dark:divide-white/10">
        <thead className="bg-zinc-50 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:bg-white/5 dark:text-zinc-400">
          <tr>
            {sortable && onSort ? (
              <>
                <SortableHeader label={t('common:fields.code')} sortKey="code" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
                <SortableHeader label={t('common:fields.name')} sortKey="name" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
              </>
            ) : (
              <>
                <th className="px-4 py-3 text-start">{t('common:fields.code')}</th>
                <th className="px-4 py-3 text-start">{t('common:fields.name')}</th>
              </>
            )}
            {isProducts ? (
              <>
                {sortable && onSort ? (
                  <SortableHeader label={t('masters:table.category')} sortKey="category" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
                ) : (
                  <th className="px-4 py-3 text-start">{t('masters:table.category')}</th>
                )}
                {sortable && onSort ? (
                  <>
                    <SortableHeader label={t('masters:table.salePrice')} sortKey="salePrice" activeSortBy={sortBy} activeSortDir={sortDir} align="end" onSort={onSort} />
                    <SortableHeader label={t('masters:table.qtyOnHand')} sortKey="stockOnHand" activeSortBy={sortBy} activeSortDir={sortDir} align="end" onSort={onSort} />
                  </>
                ) : (
                  <>
                    <th className="px-4 py-3 text-end">{t('masters:table.salePrice')}</th>
                    <th className="px-4 py-3 text-end">{t('masters:table.qtyOnHand')}</th>
                  </>
                )}
              </>
            ) : (
              <th className="px-4 py-3 text-start">{t('masters:table.details')}</th>
            )}
            {sortable && onSort ? (
              <SortableHeader label={t('common:fields.status')} sortKey="status" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
            ) : (
              <th className="px-4 py-3 text-start">{t('common:fields.status')}</th>
            )}
            <th className="ui-actions" aria-label={t('common:fields.actions')} />
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-950/5 dark:divide-white/5">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={isProducts ? 7 : 5} className="px-4 py-8 text-center text-xs text-zinc-500">
                {pending ? t('masters:page.loading') : t('masters:table.empty')}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={row.id}>
                <td className="px-4 py-3 text-xs text-zinc-500">
                  <span className="block font-mono-num">{row.code}</span>
                </td>
                <td className="px-4 py-3 font-medium text-zinc-950 dark:text-white">{row.name}</td>
                {isProducts ? (
                  <>
                    <td className="px-4 py-3 text-xs text-zinc-500">{row.categoryLabel ?? '—'}</td>
                    <td className="px-4 py-3 text-end font-mono-num text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      {formatDisplayCurrency(row.salePrice ?? 0, currencyPrefix)}
                    </td>
                    <td className="px-4 py-3 text-end font-mono-num text-xs font-semibold text-zinc-950 dark:text-white">
                      {row.qtyOnHand ?? 0}
                    </td>
                  </>
                ) : (
                  <td className="px-4 py-3 text-xs text-zinc-500">{row.details}</td>
                )}
                <td className="px-4 py-3"><StatusBadge status={row.status} /></td>
                <td className="px-4 py-3 text-end">
                  <ActionMenu>
                    <RowAction disabled={review} onClick={() => onEdit(row)}>
                      <Pencil className="size-3" /> {t('common:actions.edit')}
                    </RowAction>
                    {isProducts && onTransfer && row.entity === 'products' && (
                      <RowAction disabled={review} onClick={() => onTransfer(row)}>
                        <ArrowRightLeft className="size-3" /> {t('masters:table.transfer')}
                      </RowAction>
                    )}
                    <RowAction disabled={review} onClick={() => onToggleStatus(row)}>
                      {row.status === 'active' ? t('masters:table.archive') : t('masters:table.unarchive')}
                    </RowAction>
                    {cards.action(row.entity, row.id, row.code)}
                  </ActionMenu>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      {cards.preview}
    </TableContainer>
  );
}
