import { useState } from 'react';
import { ArrowRight, ClipboardCheck, PackageCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { DateText } from '../../components/ui/date-text';
import { SortableHeader, type SortDir } from '../../components/ui/sortable-header';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { canReviewDocument, ReviewDialog } from '../governance/document-review';
import { DocumentPrintButton } from '../settings/document-print-button';
import { GoodsReceiptDrawer } from './goods-receipt-drawer';
import { canBillOrderDirectly, formatPurchaseAmount } from './supplier-bill-rows';
import type { PurchaseOrderDto, PurchasesOverviewDto } from './purchases.types';

export interface PurchaseOrdersTableProps {
  flush?: boolean;
  orders: PurchasesOverviewDto['purchaseOrders'];
  currencyPrefix: string;
  hideCost?: boolean;
  sortBy?: string;
  sortDir?: SortDir;
  onSort?: (key: string) => void;
  onConvertToBill?: (po: PurchaseOrderDto) => void;
}

export function PurchaseOrdersTable({
  flush = false,
  orders,
  currencyPrefix,
  hideCost = false,
  sortBy,
  sortDir = 'desc',
  onSort,
  onConvertToBill,
}: PurchaseOrdersTableProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const [selectedId, setSelectedId] = useState('');
  const [reviewId, setReviewId] = useState<string | null>(null);
  const { data: session } = useSessionQuery();
  const selected = orders.find(order => order.id === selectedId);
  const canView = hasSessionPermission(session, 'grn', 'view');
  const canPrint = !hideCost && hasSessionPermission(session, 'purchase_orders', 'print');
  const canReceive = !hideCost && hasSessionPermission(session, 'grn', 'add');
  const canVoid = !hideCost && hasSessionPermission(session, 'grn', 'void');

  return (
    <>
      <TableContainer flush={flush}>
        <table className="w-full min-w-[960px] table-fixed text-start">
          <colgroup>
            <col style={{ width: '15%' }} />
            <col style={{ width: '22%' }} />
            <col style={{ width: '13%' }} />
            <col style={{ width: '20%' }} />
            <col style={{ width: '16%' }} />
            <col style={{ width: '14%' }} />
            <col style={{ width: 84 }} />
          </colgroup>
          <thead>
            <tr>
              {onSort ? (
                <>
                  <SortableHeader label={t('orders.columns.number')} sortKey="number" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
                  <SortableHeader label={t('common:fields.supplier')} sortKey="supplier" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
                  <SortableHeader label={t('orders.columns.orderDate')} sortKey="date" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
                  <th className="px-3.5 py-2.5 text-end">{t('orders.columns.orderedBilled')}</th>
                  {hideCost ? (
                    <th className="px-3.5 py-2.5 text-end">{t('common:fields.total')}</th>
                  ) : (
                    <SortableHeader label={t('common:fields.total')} sortKey="total" activeSortBy={sortBy} activeSortDir={sortDir} align="end" onSort={onSort} />
                  )}
                  <SortableHeader label={t('common:fields.status')} sortKey="status" activeSortBy={sortBy} activeSortDir={sortDir} onSort={onSort} />
                </>
              ) : (
                <>
                  <th className="px-3.5 py-2.5 text-start">{t('orders.columns.number')}</th>
                  <th className="px-3.5 py-2.5 text-start">{t('common:fields.supplier')}</th>
                  <th className="px-3.5 py-2.5 text-start">{t('orders.columns.orderDate')}</th>
                  <th className="px-3.5 py-2.5 text-end">{t('orders.columns.orderedBilled')}</th>
                  <th className="px-3.5 py-2.5 text-end">{t('common:fields.total')}</th>
                  <th className="px-3.5 py-2.5 text-start">{t('common:fields.status')}</th>
                </>
              )}
              <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />
            </tr>
          </thead>
          <tbody>
            {orders.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-[13px] text-[var(--ui-fg-muted)]">
                  {t('orders.empty')}
                </td>
              </tr>
            ) : (
              orders.map((po) => {
                const orderedQty = po.lines.reduce((s, l) => s + l.qtyOrdered, 0);
                const billedQty = po.lines.reduce((s, l) => s + l.qtyBilled, 0);
                const receivedQty = po.lines.reduce((s, l) => s + l.qtyReceived, 0);
                const open = po.status === 'approved' || po.status === 'partially_fulfilled';
                const canBill = canBillOrderDirectly(po);
                const goods = canView && po.lines.some(l => l.isStock) && (receivedQty > 0 || (open && canReceive));
                const menuItems: ActionMenuItem[] = [];

                if (goods) {
                  menuItems.push({
                    label: receivedQty ? t('goods.view') : t('goods.receive'),
                    icon: <PackageCheck />,
                    onClick: () => setSelectedId(po.id),
                  });
                }

                if (canBill && onConvertToBill) {
                  menuItems.push({
                    label: t('actions.convertToBill'),
                    icon: <ArrowRight />,
                    onClick: () => onConvertToBill(po),
                  });
                }

                if (!hideCost && canReviewDocument(po.status, 'PO')) {
                  menuItems.push({
                    label: t('common:review.title'),
                    icon: <ClipboardCheck />,
                    onClick: () => setReviewId(po.id),
                  });
                }

                return (
                  <tr key={po.id}>
                    <td className="px-3.5 py-2">
                      <div className="font-mono-num truncate font-medium text-[var(--ui-fg-base)]">{po.poNumber}</div>
                      {po.notes && (
                        <p className="truncate text-xs text-[var(--ui-fg-muted)]" title={po.notes}>{po.notes}</p>
                      )}
                    </td>
                    <td className="truncate px-3.5 py-2 font-medium text-[var(--ui-fg-base)]" title={po.supplierName}>{po.supplierName}</td>
                    <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-[var(--ui-fg-muted)]"><DateText value={po.orderDate} /></td>
                    <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end text-[var(--ui-fg-subtle)]">
                      <span dir="ltr">{Number(orderedQty.toFixed(4))} / {Number(receivedQty.toFixed(4))} / {Number(billedQty.toFixed(4))}</span>
                    </td>
                    <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end font-medium text-[var(--ui-fg-base)]">
                      {hideCost ? 'Hidden' : formatPurchaseAmount(po.total, po.currencyCode, currencyPrefix)}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2"><StatusBadge status={po.status} /></td>
                    <td className="whitespace-nowrap px-3.5 py-2 text-end">
                      <div className="inline-flex items-center justify-end gap-0.5">
                        {canPrint && <DocumentPrintButton iconOnly template="purchaseOrderTemplate" id={po.id} number={po.poNumber} />}
                        <ActionMenu variant="icon" ariaLabel={t('common:fields.actions')} items={menuItems} />
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </TableContainer>
      {selected && canView && (
        <GoodsReceiptDrawer order={selected} canReceive={canReceive} canVoid={canVoid}
          canPrint={hasSessionPermission(session, 'grn', 'print')} canBill={Boolean(onConvertToBill)} onClose={() => setSelectedId('')} />
      )}
      {reviewId && <ReviewDialog target={{ type: 'PO', id: reviewId }} onClose={() => setReviewId(null)} />}
    </>
  );
}
