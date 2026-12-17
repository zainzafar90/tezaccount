import type { FactItem } from '../../design/expand-row';
import { friendlyDate } from '../../design/friendly-date';
import { formatMajorMoney } from '../../design/money';
import type { InvoiceDetail } from './sales-register';

export function invoiceLineFacts(line: InvoiceDetail['lines'][number], currency: string, includeDivision: boolean): FactItem[] {
  const facts: FactItem[] = [];

  if (line.productCode) {
    facts.push({ label: 'Code', value: line.productCode });
  }

  if (includeDivision && line.unitName) {
    facts.push({ label: 'Division', value: line.unitName });
  }

  if (line.lotCode) {
    facts.push({ label: 'Lot', value: line.lotCode });
  }

  if (line.serialNumber) {
    facts.push({ label: 'Serial', value: line.serialNumber });
  }

  if (line.discount && line.discount > 0) {
    facts.push({ label: 'Discount', value: `− ${formatMajorMoney(line.discount, currency)}` });
  }

  if (line.tax && line.tax > 0) {
    facts.push({ label: 'Tax', value: formatMajorMoney(line.tax, currency) });
  }

  if (line.claimExpiresAt) {
    facts.push({ label: 'Warranty until', value: friendlyDate(line.claimExpiresAt) });
  }

  return facts;
}

export function invoiceDetails(invoice: InvoiceDetail['invoice'], singleDivision?: string): FactItem[] {
  const rows: FactItem[] = [];

  if (invoice.reference?.trim()) {
    rows.push({ label: 'Reference', value: invoice.reference.trim() });
  }

  if (invoice.priceListName?.trim()) {
    rows.push({ label: 'Price list', value: invoice.priceListName.trim() });
  }

  if (invoice.fbrInvoiceNumber?.trim()) {
    rows.push({ label: 'FBR No.', value: invoice.fbrInvoiceNumber.trim() });
  }

  if (singleDivision) {
    rows.push({ label: 'Division', value: singleDivision });
  }

  return rows;
}
