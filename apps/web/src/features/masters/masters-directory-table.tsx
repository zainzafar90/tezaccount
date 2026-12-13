import { useReviewMode } from '../../app/review-mode';
import { Archive, ArrowRightLeft, Pencil, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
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
      <table className="w-full min-w-[920px] table-fixed text-start">
        <colgroup>
          <col style={{ width: '13%' }} />
          <col style={{ width: isProducts ? '27%' : '36%' }} />
          {isProducts ? (
            <>
              <col style={{ width: '18%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '13%' }} />
            </>
          ) : (
            <col style={{ width: '28%' }} />
          )}
          <col style={{ width: '11%' }} />
          <col style={{ width: 84 }} />
        </colgroup>
        <thead>
          <tr>
            {sortable && onSort ? (
              <>
                <SortableHeader label={t('common:fields.code')} sortKey="code" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
                <SortableHeader label={t('common:fields.name')} sortKey="name" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
              </>
            ) : (
              <>
                <th className="px-3.5 py-2.5 text-start">{t('common:fields.code')}</th>
                <th className="px-3.5 py-2.5 text-start">{t('common:fields.name')}</th>
              </>
            )}
            {isProducts ? (
              <>
                {sortable && onSort ? (
                  <SortableHeader label={t('masters:table.category')} sortKey="category" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
                ) : (
                  <th className="px-3.5 py-2.5 text-start">{t('masters:table.category')}</th>
                )}
                {sortable && onSort ? (
                  <>
                    <SortableHeader label={t('masters:table.salePrice')} sortKey="salePrice" activeSortBy={sortBy} activeSortDir={sortDir} align="end" onSort={onSort} />
                    <SortableHeader label={t('masters:table.qtyOnHand')} sortKey="stockOnHand" activeSortBy={sortBy} activeSortDir={sortDir} align="end" onSort={onSort} />
                  </>
                ) : (
                  <>
                    <th className="px-3.5 py-2.5 text-end">{t('masters:table.salePrice')}</th>
                    <th className="px-3.5 py-2.5 text-end">{t('masters:table.qtyOnHand')}</th>
                  </>
                )}
              </>
            ) : (
              <th className="px-3.5 py-2.5 text-start">{t('masters:table.details')}</th>
            )}
            {sortable && onSort ? (
              <SortableHeader label={t('common:fields.status')} sortKey="status" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
            ) : (
              <th className="px-3.5 py-2.5 text-start">{t('common:fields.status')}</th>
            )}
            <th className="sticky end-0 bg-[var(--ui-bg-subtle)] px-3.5 py-2.5 text-end">{t('masters:table.action')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={isProducts ? 7 : 5} className="px-4 py-10 text-center text-[13px] text-[var(--ui-fg-muted)]">
                {pending ? t('masters:page.loading') : t('masters:table.empty')}
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const items: ActionMenuItem[] = [
                { label: t('common:actions.edit'), icon: <Pencil />, disabled: review, onClick: () => onEdit(row) },
              ];

              if (isProducts && onTransfer && row.entity === 'products') {
                items.push({ label: t('masters:table.transfer'), icon: <ArrowRightLeft />, disabled: review, onClick: () => onTransfer(row) });
              }

              items.push({
                label: row.status === 'active' ? t('masters:table.archive') : t('masters:table.unarchive'),
                icon: row.status === 'active' ? <Archive /> : <RotateCcw />,
                disabled: review,
                separatorBefore: true,
                onClick: () => onToggleStatus(row),
              });

              return (
                <tr key={row.id}>
                  <td className="font-mono-num truncate px-3.5 py-2 text-[var(--ui-fg-muted)]">{row.code}</td>
                  <td className="truncate px-3.5 py-2 font-medium text-[var(--ui-fg-base)]" title={row.name}>{row.name}</td>
                  {isProducts ? (
                    <>
                      <td className="truncate px-3.5 py-2 text-[var(--ui-fg-muted)]" title={row.categoryLabel ?? undefined}>{row.categoryLabel ?? '—'}</td>
                      <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end font-medium text-[var(--ui-fg-base)]">
                        {formatDisplayCurrency(row.salePrice ?? 0, currencyPrefix)}
                      </td>
                      <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end font-medium text-[var(--ui-fg-base)]">
                        {row.qtyOnHand ?? 0}
                      </td>
                    </>
                  ) : (
                    <td className="truncate px-3.5 py-2 text-[var(--ui-fg-muted)]">{row.details}</td>
                  )}
                  <td className="whitespace-nowrap px-3.5 py-2"><StatusBadge status={row.status} /></td>
                  <td className="sticky end-0 whitespace-nowrap bg-[var(--ui-bg-base)] px-3.5 py-2 text-end">
                    <div className="inline-flex items-center justify-end gap-0.5">
                      {cards.button(row.entity, row.id, row.code)}
                      <ActionMenu variant="icon" ariaLabel={t('common:fields.actions')} items={items} />
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
      {cards.preview}
    </TableContainer>
  );
}
