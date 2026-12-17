import { formatAllocationModeLabel } from '@tezaccount/shared';
import { paymentModeLabel } from '../../design/document-labels';
import type { FactItem } from '../../design/expand-row';
import { friendlyDate } from '../../design/friendly-date';
import type { SupplierBillDetail, SupplierPaymentDetail } from './purchase-detail.schemas';

export function billLineFacts(line: SupplierBillDetail['lines'][number]): FactItem[] {
  const facts: FactItem[] = [];

  if (line.productCode) {
    facts.push({ label: 'Code', value: line.productCode });
  }

  if (line.lotCode) {
    facts.push({ label: 'Lot', value: line.lotCode });
  }

  if (line.supplierWarrantyUntil) {
    facts.push({ label: 'Warranty until', value: friendlyDate(line.supplierWarrantyUntil) });
  }

  if (line.shelfExpiryDate) {
    facts.push({ label: 'Expires', value: friendlyDate(line.shelfExpiryDate) });
  }

  return facts;
}

export function billDetails(bill: SupplierBillDetail['bill'], baseCurrency: string): FactItem[] {
  const rows: FactItem[] = [];
  const docCcy = bill.currencyCode.toUpperCase();

  if (bill.reference.trim()) {
    rows.push({ label: 'Reference', value: bill.reference.trim() });
  }

  if (bill.shipmentRef?.trim()) {
    rows.push({ label: 'Shipment', value: bill.shipmentRef.trim() });
  }

  if (docCcy !== baseCurrency) {
    rows.push({ label: 'Exchange rate', value: `1 ${docCcy} = ${bill.exchangeRate} ${baseCurrency}` });
  }

  return rows;
}

export function supplierPaymentFacts(payment: SupplierPaymentDetail['payment']): FactItem[] {
  const facts: FactItem[] = [{ label: 'Method', value: paymentModeLabel(payment.paymentMode) }];
  const bankLabel = payment.bankName === '—'
    ? ''
    : [payment.bankCode.trim(), payment.bankName.trim()].filter(Boolean).join(' · ');

  if (bankLabel) {
    facts.push({ label: 'Account', value: bankLabel });
  }

  if (payment.allocationMode?.trim()) {
    facts.push({ label: 'Allocation', value: formatAllocationModeLabel(payment.allocationMode) });
  }

  return facts;
}
