import { useState } from 'react';
import { ArrowRight, PackageCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DocumentReviewButton } from '../governance/document-review';
import { DateText } from '../../components/ui/date-text';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { SortableHeader, type SortDir } from '../../components/ui/sortable-header';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { DocumentPrintButton } from '../settings/document-print-button';
import { GoodsReceiptDrawer } from './goods-receipt-drawer';
import { canBillOrderDirectly, formatPurchaseAmount } from './supplier-bill-rows';
import type { PurchaseOrderDto, PurchasesOverviewDto } from './purchases.types';

export interface PurchaseOrdersTableProps {
  orders: PurchasesOverviewDto['purchaseOrders'];
  currencyPrefix: string;
  hideCost?: boolean;
  sortBy?: string;
  sortDir?: SortDir;
  onSort?: (key: string) => void;
  onConvertToBill?: (po: PurchaseOrderDto) => void;
}

const HEADER = 'h-10 px-4 first:ps-6';

function sumQty(po: PurchaseOrderDto, key: 'qtyOrdered' | 'qtyReceived' | 'qtyBilled') {
  return po.lines.reduce((total, line) => total + line[key], 0);
}

function qtyLabel(value: number) {
  return Number(value.toFixed(4));
}

export function PurchaseOrdersTable({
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
  const { data: session } = useSessionQuery();
  const selected = orders.find(order => order.id === selectedId);
  const canView = hasSessionPermission(session, 'grn', 'view');
  const canPrint = !hideCost && hasSessionPermission(session, 'purchase_orders', 'print');
  const canReceive = !hideCost && hasSessionPermission(session, 'grn', 'add');
  const canVoid = !hideCost && hasSessionPermission(session, 'grn', 'void');

  function header(label: string, key: string, className: string, align: 'start' | 'end' = 'start') {
    if (!onSort || (key === 'total' && hideCost)) {
      return <TableHeaderCell align={align} className={className}>{label}</TableHeaderCell>;
    }

    return (
      <SortableHeader label={label} sortKey={key} activeSortBy={sortBy} activeSortDir={sortDir} align={align}
        className={HEADER + ' ' + className} onSort={onSort} />
    );
  }

  return (
    <>
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              {header(t('orders.columns.number'), 'number', 'min-w-44')}
              {header(t('common:fields.supplier'), 'supplier', 'min-w-44')}
              {header(t('orders.columns.orderDate'), 'date', 'w-32')}
              <TableHeaderCell align="end" className="w-48">{t('orders.columns.orderedBilled')}</TableHeaderCell>
              {header(t('common:fields.total'), 'total', 'w-36', 'end')}
              {header(t('common:fields.status'), 'status', 'w-36')}
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {orders.length === 0 && <TableEmptyRow colSpan={7}>{t('orders.empty')}</TableEmptyRow>}
            {orders.map((po) => {
              const receivedQty = sumQty(po, 'qtyReceived');
              const open = po.status === 'approved' || po.status === 'partially_fulfilled';
              const goods = canView && po.lines.some(l => l.isStock) && (receivedQty > 0 || (open && canReceive));

              return (
                <TableRow key={po.id}>
                  <TableCell>
                    <span className="font-mono-num font-medium text-ui-fg-base">{po.poNumber}</span>
                    {po.notes && <p className="max-w-44 truncate text-xs text-ui-fg-muted" title={po.notes}>{po.notes}</p>}
                  </TableCell>
                  <TableCell>
                    <span className="block max-w-44 truncate text-ui-fg-base" title={po.supplierName}>{po.supplierName}</span>
                  </TableCell>
                  <TableCell className="font-mono-num whitespace-nowrap"><DateText value={po.orderDate} /></TableCell>
                  <TableCell isNumeric>
                    <span dir="ltr">{qtyLabel(sumQty(po, 'qtyOrdered'))} / {qtyLabel(receivedQty)} / {qtyLabel(sumQty(po, 'qtyBilled'))}</span>
                  </TableCell>
                  <TableCell isNumeric className="font-medium text-ui-fg-base">
                    {hideCost ? t('page.hidden') : formatPurchaseAmount(po.total, po.currencyCode, currencyPrefix)}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={po.status} />
                    {!hideCost && <div className="mt-1 empty:hidden"><DocumentReviewButton id={po.id} status={po.status} type="PO" /></div>}
                  </TableCell>
                  <TableActionsCell>
                    <div className="inline-flex items-center gap-1">
                      {canPrint && <DocumentPrintButton template="purchaseOrderTemplate" id={po.id} number={po.poNumber} />}
                      <RowActionMenu
                        groups={[[
                          goods && { label: receivedQty ? t('goods.view') : t('goods.receive'), icon: <PackageCheck />, onClick: () => setSelectedId(po.id) },
                          canBillOrderDirectly(po) && onConvertToBill && { label: t('actions.convertToBill'), icon: <ArrowRight className="rtl:rotate-180" />, onClick: () => onConvertToBill(po) },
                        ]]}
                      />
                    </div>
                  </TableActionsCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
      {selected && canView && (
        <GoodsReceiptDrawer order={selected} canReceive={canReceive} canVoid={canVoid}
          canPrint={hasSessionPermission(session, 'grn', 'print')} canBill={Boolean(onConvertToBill)} onClose={() => setSelectedId('')} />
      )}
    </>
  );
}
