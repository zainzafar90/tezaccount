import { formatMinor, minorStringToBigInt } from './money.js';

interface StatementItem {
  productCode: string;
  productName: string;
  serialNumber?: string | null;
  lineTotal: number;
  lineTotalMinor: string;
}

export interface ReturnTarget {
  invoiceId: string;
  lineId: string;
}

export interface SupplierPaymentAllocationDto {
  billNumber: string;
  unitName: string;
  allocated: number;
  allocatedMinor: string;
}

export interface SupplierPaymentStatementDetailDto {
  paymentMode: string;
  bankCode: string;
  bankName: string;
  allocationMode: string;
  currencyCode: string;
  exchangeRate: number;
  cashAmount: number;
  cashAmountTxn: number;
  whtAmount: number;
  whtAmountMinor: string;
  totalSettled: number;
  unallocated: number;
  unallocatedMinor: string;
  realizedFxGainLoss: number;
  allocations: SupplierPaymentAllocationDto[];
}

export type StatementLineItemDto = StatementItem & (
  | { kind: 'invoice'; qty: number; returnTarget?: ReturnTarget; unitPrice: number; unitPriceMinor: string; discountMinor: string; taxMinor: string }
  | { kind: 'credit'; qty: number; unitPrice: number; unitPriceMinor: string; taxMinor: string }
  | { kind: 'claim'; qty: number; resolution: 'invoice_credit'; sourceInvoiceId: string; sourceInvoiceNumber: string; sourceLineNo: number }
  | { kind: 'bill_line'; qty: number | null }
);

const defaultLabels = {
  discount: 'discount',
  tax: 'tax',
  invoiceCredit: 'Invoice credit',
  quantity: 'Qty',
  net: 'Net',
};

const PAYMENT_MODE_LABELS: Record<string, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank Transfer',
  cheque: 'Cheque',
  wallet: 'Wallet',
  online_wallet: 'Online Wallet',
  card: 'Card',
  pdc: 'PDC',
  contra: 'Contra',
};

const ALLOC_MODE_LABELS: Record<string, string> = {
  pro_rata: 'Proportional',
  priority_waterfall: 'Priority Order',
  manual: 'Manual Split',
};

function amount(minor: string | bigint): string {
  return formatMinor(minorStringToBigInt(minor), '').trim();
}

export function formatStatementLine(item: StatementLineItemDto, labels = defaultLabels): string {
  const total = amount(item.lineTotalMinor);

  if (item.kind === 'bill_line') {
    return item.qty === null ? total : `${labels.quantity} ${item.qty} · ${total}`;
  }

  if (item.kind === 'claim') {
    return `${labels.invoiceCredit} · ${item.sourceInvoiceNumber} #${item.sourceLineNo} · ${labels.quantity} ${item.qty} · ${total}`;
  }

  const tax = minorStringToBigInt(item.taxMinor);
  const taxText = tax === 0n ? '' : ` + ${amount(tax)} ${labels.tax}`;

  if (item.kind === 'credit') {
    /* Partial returns allocate the posted net proportionally. */
    const net = minorStringToBigInt(item.lineTotalMinor) - tax;
    const breakdown = tax === 0n ? total : `${amount(net)}${taxText} = ${total}`;

    return `${labels.quantity} ${item.qty} · ${labels.net} ${breakdown}`;
  }

  const discount = minorStringToBigInt(item.discountMinor);
  const discountText = discount === 0n ? '' : ` - ${amount(discount)} ${labels.discount}`;

  return `${item.qty} × ${amount(item.unitPriceMinor)}${discountText}${taxText} = ${total}`;
}

export function formatPaymentModeLabel(mode: string): string {
  return PAYMENT_MODE_LABELS[mode] ?? mode.replace(/_/g, ' ');
}

export function formatAllocationModeLabel(mode: string): string {
  return ALLOC_MODE_LABELS[mode] ?? mode.replace(/_/g, ' ');
}
