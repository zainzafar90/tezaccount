import { Ban, BookOpen, Eye, FileText, PackageCheck } from 'lucide-react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { Badge } from '../../components/ui/badge';
import { DateText } from '../../components/ui/date-text';
import { RowActionMenu, type RowActionGroup } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableActionsCell, TableCell, TableRow } from '../../components/ui/table';
import type { VoidDocumentTarget } from '../../components/ui/void-document-dialog';
import { PurchaseRegisterTable, type PurchasePdfTarget, type PurchaseRegisterColumns } from './purchase-payments-table';
import type { PurchasesOverviewDto, SupplierBillDto } from './purchases.types';

type Supplier = PurchasesOverviewDto['suppliers'][number];

export interface PurchaseBillsTableProps {
  bills: PurchasesOverviewDto['bills'];
  columns: PurchaseRegisterColumns;
  supById: Map<string, Supplier>;
  currencyPrefix: string;
  today: string;
  hideCost?: boolean;
  canVoid?: boolean;
  onViewBill: (billId: string) => void;
  onOpenPdf: (target: PurchasePdfTarget) => void;
  onOpenVoid: (target: VoidDocumentTarget) => void;
}

interface ActionContext extends Pick<PurchaseBillsTableProps, 'currencyPrefix' | 'today' | 'hideCost' | 'canVoid' | 'onViewBill' | 'onOpenPdf' | 'onOpenVoid'> {
  t: TFunction<['purchases', 'common']>;
  sup?: Supplier;
}

function billActions(bill: SupplierBillDto, ctx: ActionContext): RowActionGroup[] {
  const { t, sup, currencyPrefix, hideCost, onOpenPdf } = ctx;
  const billUrl = `/api/purchases/bills/${encodeURIComponent(bill.id)}`;
  const canVoid = ctx.canVoid && bill.docType === 'VI' && bill.status === 'approved' && bill.paid === 0;

  return [
    [
      !hideCost && { label: t('viewDrawer.action'), icon: <Eye />, onClick: () => ctx.onViewBill(bill.id) },
      !hideCost && {
        label: t('actions.pdf'), icon: <FileText />, onClick: () => onOpenPdf({
          title: t('bills.pdfTitle', { number: bill.billNumber }), url: `${billUrl}/pdf`, filename: bill.billNumber,
          documentType: bill.docType === 'VC' ? 'VC' : 'VI', supportsThermal: true, sharePhone: sup?.phone ?? undefined,
          summary: t('bills.summary', {
            number: bill.billNumber, supplier: bill.supplierName,
            total: formatDisplayCurrency(bill.total, currencyPrefix), due: formatDisplayCurrency(bill.balanceDue, currencyPrefix),
          }),
        }),
      },
      bill.canPrintGoodsReceipt && {
        label: t('goods.receipt'), icon: <PackageCheck />, onClick: () => onOpenPdf({
          title: t('goods.billReceipt', { number: bill.billNumber }), url: `${billUrl}/goods-receipt/pdf`,
          filename: `GRNVI-${bill.billNumber}`, documentType: 'GRNVI', supportsThermal: false,
        }),
      },
      !hideCost && {
        label: t('actions.statement'), icon: <BookOpen />, onClick: () => onOpenPdf({
          title: t('bills.statementTitle', { supplier: bill.supplierName }), url: `/api/purchases/suppliers/${encodeURIComponent(bill.supplierId)}/statement/pdf`,
          filename: `${sup?.accountNumber ?? 'supplier'}-statement`, supportsThermal: false, sharePhone: sup?.phone ?? undefined,
        }),
      },
    ],
    [
      canVoid && {
        label: t('common:actions.void'), icon: <Ban />, danger: true, onClick: () => ctx.onOpenVoid({
          title: t('bills.voidTitle', { number: bill.billNumber }), endpoint: `${billUrl}/void`, voucherNo: bill.billNumber, defaultDate: ctx.today,
        }),
      },
    ],
  ];
}

export function PurchaseBillsTable({ bills, columns, supById, hideCost = false, canVoid = true, ...rest }: PurchaseBillsTableProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const { currencyPrefix } = rest;

  return (
    <PurchaseRegisterTable columns={columns} empty={bills.length === 0 && t('bills.empty')}>
      {bills.map((bill) => {
        const isForeign = Boolean(bill.currencyCode && bill.currencyCode !== 'PKR');
        const billPrefix = isForeign ? (bill.currencyCode ?? currencyPrefix) : currencyPrefix;
        const displayTotal = isForeign ? (bill.totalTxn ?? bill.total) : bill.total;
        const displayDue = isForeign ? (bill.balanceDueTxn ?? bill.balanceDue) : bill.balanceDue;
        const sub = [bill.shipmentRef, bill.reference].filter(Boolean).join(' · ');

        return (
          <TableRow key={bill.id} className={bill.status === 'voided' ? 'opacity-55' : undefined}>
            <TableCell hidden={columns.hidden('number')} className="min-w-44">
              <div className="flex items-center gap-1.5">
                {hideCost ? (
                  <span className="font-mono-num font-medium text-ui-fg-base">{bill.billNumber}</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => rest.onViewBill(bill.id)}
                    className="cursor-pointer font-mono-num font-medium text-ui-fg-base hover:text-ui-fg-interactive hover:underline"
                  >
                    {bill.billNumber}
                  </button>
                )}
                {isForeign && <Badge color="sky">{bill.currencyCode}</Badge>}
              </div>
              {sub && <p className="max-w-56 truncate text-xs text-ui-fg-muted" title={sub}>{sub}</p>}
              {bill.notes && <p className="max-w-56 truncate text-xs text-ui-fg-muted" title={bill.notes}>{bill.notes}</p>}
            </TableCell>
            <TableCell hidden={columns.hidden('supplier')} className="min-w-48">
              <span className="block max-w-60 truncate text-ui-fg-base" title={bill.supplierName}>{bill.supplierName}</span>
            </TableCell>
            <TableCell hidden={columns.hidden('date')} className="w-28 font-mono-num whitespace-nowrap"><DateText value={bill.billDate} /></TableCell>
            {!hideCost && (
              <>
                <TableCell hidden={columns.hidden('total')} isNumeric className="w-36 text-ui-fg-base">
                  <div>{formatDisplayCurrency(displayTotal, billPrefix)}</div>
                  {isForeign && <div className="text-xs text-ui-fg-muted">{formatDisplayCurrency(bill.total, currencyPrefix)}</div>}
                </TableCell>
                <TableCell hidden={columns.hidden('balanceDue')} isNumeric className={`w-36 font-medium ${displayDue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-ui-fg-muted'}`}>
                  <div>{formatDisplayCurrency(displayDue, billPrefix)}</div>
                  {isForeign && bill.balanceDue > 0 && <div className="text-xs font-normal text-ui-fg-muted">{formatDisplayCurrency(bill.balanceDue, currencyPrefix)}</div>}
                </TableCell>
              </>
            )}
            <TableCell hidden={columns.hidden('status')} className="w-36"><StatusBadge status={bill.status} /></TableCell>
            <TableActionsCell>
              <RowActionMenu groups={billActions(bill, { ...rest, t, sup: supById.get(bill.supplierId), hideCost, canVoid })} />
            </TableActionsCell>
          </TableRow>
        );
      })}
    </PurchaseRegisterTable>
  );
}
