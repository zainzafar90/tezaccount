import {
  formatAllocationModeLabel, formatPaymentModeLabel, minorStringToBigInt, minorToNumber,
  type SupplierPaymentStatementDetailDto,
} from '@tezaccount/shared';
import type { ReportItem } from './report-items.query.js';

export const SUPPLIER_PAYMENT_COLUMNS = [
  { key: 'paymentMode', label: 'Payment Mode' },
  { key: 'bankAccount', label: 'Bank / Cash Account' },
  { key: 'divisions', label: 'Division' },
  { key: 'documents', label: 'Documents' },
  { key: 'wht', label: 'WHT', type: 'number' },
] as const;

export const EMPTY_PAYMENT_FIELDS = {
  paymentMode: null,
  bankAccount: null,
  divisions: null,
  documents: null,
  wht: null,
} as const;

export function supplierPaymentDetailItems(payment: SupplierPaymentStatementDetailDto): ReportItem[] | undefined {
  const mode = formatAllocationModeLabel(payment.allocationMode);
  const rows: ReportItem[] = payment.allocations.map((alloc) => ({
    productId: null,
    code: alloc.billNumber,
    product: `${alloc.unitName} (${mode})`,
    qty: null,
    amount: minorStringToBigInt(alloc.allocatedMinor),
  }));
  const unallocatedMinor = minorStringToBigInt(payment.unallocatedMinor);

  if (unallocatedMinor > 0n) {
    rows.push({
      productId: null,
      code: 'ADV',
      product: 'Unallocated Advance',
      qty: null,
      amount: unallocatedMinor,
    });
  }

  return rows.length > 0 ? rows : undefined;
}

export function formatSupplierPaymentReportFields(payment: SupplierPaymentStatementDetailDto | undefined, digits: number) {
  if (!payment) {
    return EMPTY_PAYMENT_FIELDS;
  }

  const bankAccount = [payment.bankCode, payment.bankName].filter(Boolean).join(' · ') || null;
  const divisions = [...new Set(payment.allocations.map((a) => a.unitName))].join(', ') || null;
  const docs = [...new Set(payment.allocations.map((a) => a.billNumber))];
  const unallocatedMinor = minorStringToBigInt(payment.unallocatedMinor);
  const whtMinor = minorStringToBigInt(payment.whtAmountMinor);
  let documents: string | null = null;

  if (docs.length > 0) {
    documents = docs.join(', ');
  } else if (unallocatedMinor > 0n) {
    documents = 'Advance';
  }

  return {
    paymentMode: formatPaymentModeLabel(payment.paymentMode),
    bankAccount,
    divisions,
    documents,
    wht: whtMinor > 0n ? minorToNumber(whtMinor, digits) : null,
  };
}
