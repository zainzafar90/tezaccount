import { formatDisplayDate } from '@tezaccount/shared';
import type { getSupplierBillDetail, getSupplierPaymentDetail } from '../purchases/purchase-detail-and-statement.query.js';
import type { getSalesReceiptDetail } from '../sales/sales-receipt-detail.query.js';
import { A4_CONTENT_W, A4_MARGIN, formatMoney, renderPdfBuffer, safeText, taxLabel, type OrgLetterhead } from './pdf-core.helper.js';
import {
  drawA4Letterhead,
  drawPartyAndMetaBox,
  drawTotalsAndSignatures,
  drawVectorTable,
  formatVoucherStatus,
  partyLines,
  rowsIf,
} from './pdf-layout.helper.js';
import { renderThermalVoucher } from './thermal-pdf.renderer.js';

type ReceiptPdfDetail = Awaited<ReturnType<typeof getSalesReceiptDetail>>;
type SupplierBillPdfDetail = Awaited<ReturnType<typeof getSupplierBillDetail>>;
type SupplierPaymentPdfDetail = Awaited<ReturnType<typeof getSupplierPaymentDetail>>;
type Pair = [string, string];
export type VoucherPdfTemplate = 'a4' | 'mini80mm';

function formatters(org: OrgLetterhead) {
  return {
    fmtDate: (iso: string | null | undefined) => formatDisplayDate(iso, org.dateFormat),
    money: (amount: number) => formatMoney(amount, org.currency),
  };
}

function allocationColumns(first: string, last: string) {
  return [{ label: first, width: 175 }, { label: 'Business Division', width: 220 }, { label: last, width: A4_CONTENT_W - 395, align: 'right' as const }];
}

export async function renderSalesReceiptPdf(d: ReceiptPdfDetail, template: VoucherPdfTemplate): Promise<Buffer> {
  const { fmtDate, money } = formatters(d.org);
  const r = d.receipt;

  if (template === 'mini80mm') {
    return renderThermalVoucher(d.org, 'CUSTOMER RECEIPT VOUCHER', r.voucherNo, fmtDate(r.receiptDate), safeText(d.customer.name, d.customer.accountNumber), [
      ['Payment Mode', r.paymentMode.toUpperCase()],
      ['Deposit Account', `${r.bankCode} ${r.bankName}`],
      ['Cash / Bank Received', money(r.cashAmount)],
      ...rowsIf<Pair>(r.whtAmount > 0, ['WHT Certificate', money(r.whtAmount)]),
      ...rowsIf<Pair>(r.unallocated > 0, ['Unapplied Advance', money(r.unallocated)]),
      ...rowsIf<Pair>(r.notes, ['Notes', safeText(r.notes)]),
      ['TOTAL SETTLED', money(r.totalSettled)],
    ], 'Received with thanks | TezAccount');
  }

  return renderPdfBuffer({ size: 'A4', margin: A4_MARGIN }, (doc) => {
    let y = drawA4Letterhead(doc, d.org, 'CUSTOMER RECEIPT', r.voucherNo, `Mode: ${r.paymentMode.toUpperCase()}`);

    y = drawPartyAndMetaBox(doc, y, 'Received From Customer', partyLines(d.customer), [
      ['Receipt Date', fmtDate(r.receiptDate)],
      ['Deposit Account', `${r.bankCode} ${r.bankName}`],
      ['Split Mode', r.allocationMode],
      ['Reference', r.reference || '-'],
    ]);
    const rows = d.allocations.map((a) => [a.invoiceNumber, a.unitName, money(a.allocated)]);

    if (r.unallocated > 0 || rows.length === 0) {
      rows.push(['On-Account Credit / Unapplied', 'Customer Ledger (230201)', money(r.unallocated > 0 ? r.unallocated : r.totalSettled)]);
    }

    y = drawVectorTable(doc, y, allocationColumns('Invoice #', 'Amount Allocated'), rows);
    drawTotalsAndSignatures(doc, y, [
      { label: 'Cash / Bank Received', value: money(r.cashAmount) },
      ...rowsIf(r.whtAmount > 0, { label: 'WHT Deducted', value: money(r.whtAmount) }),
      { label: 'Total Credited', value: money(r.totalSettled), bold: true, accent: true },
    ], ['Cashier / Receiver', 'Customer Acknowledgement'], r.notes);
  });
}

export async function renderSupplierBillPdf(d: SupplierBillPdfDetail, template: VoucherPdfTemplate): Promise<Buffer> {
  const { fmtDate, money } = formatters(d.org);
  const b = d.bill;
  const isForeign = Boolean(b.currencyCode && b.currencyCode !== d.org.currency);
  const currencyMeta = isForeign ? `${b.currencyCode} @ ${b.exchangeRate}` : d.org.currency;

  if (template === 'mini80mm') {
    return renderThermalVoucher(d.org, b.docType === 'VC' ? 'SUPPLIER CREDIT NOTE' : 'SUPPLIER BILL VOUCHER', b.billNumber, fmtDate(b.billDate), safeText(d.supplier.name, d.supplier.accountNumber), [
      ['Due Date', fmtDate(b.dueDate)],
      ...rowsIf<Pair>(isForeign, ['Currency', currencyMeta], ['Foreign Total', formatMoney(b.totalTxn, b.currencyCode)]),
      ['Subtotal', money(b.subtotal)],
      ['Tax', money(b.tax)],
      ['TOTAL BILL', money(b.total)],
      ...rowsIf<Pair>(b.credited > 0, ['Credited (VC)', money(b.credited)]),
      ...rowsIf<Pair>(b.notes, ['Notes', safeText(b.notes)]),
      ['Balance Due', money(b.balanceDue)],
    ], 'Purchase & Dual-Clock Inventory Voucher | TezAccount');
  }

  return renderPdfBuffer({ size: 'A4', margin: A4_MARGIN }, (doc) => {
    const title = b.docType === 'VC' ? 'SUPPLIER CREDIT NOTE' : 'SUPPLIER BILL (VI)';
    let y = drawA4Letterhead(doc, d.org, title, b.billNumber, `Status: ${formatVoucherStatus(b.status)}`);

    y = drawPartyAndMetaBox(doc, y, 'Supplier / Vendor', partyLines(d.supplier, d.supplier.address), [
      ['Bill Date', fmtDate(b.billDate)], ['Due Date', fmtDate(b.dueDate)], ['Currency', currencyMeta],
      b.shipmentRef ? ['Shipment Ref', b.shipmentRef] : ['Voucher Type', b.docType],
    ]);
    const tableRows = [
      ...d.lines.map((l) => {
        const wtyDate = l.supplierWarrantyUntil || l.shelfExpiryDate;

        return [
          `${safeText(l.productName, l.productCode || 'Item')}${l.lotCode ? ` (${l.lotCode})` : ''}`,
          wtyDate ? fmtDate(wtyDate) : '-', String(l.qty), formatMoney(l.unitCost, ''), formatMoney(l.lineTotal, ''),
        ];
      }),
      ...d.expenseLines.map((e) => [`${e.accountCode} ${e.accountName} - ${e.description}`, 'Expense', '1', formatMoney(e.amount, ''), formatMoney(e.amount, '')]),
    ];

    y = drawVectorTable(
      doc, y,
      [
        { label: 'Item / Expense & Lot', width: 225 }, { label: 'Warranty / Expiry', width: 95 },
        { label: 'Qty', width: 45, align: 'right' }, { label: 'Unit Cost', width: 75, align: 'right' },
        { label: 'Ex-Tax Total', width: A4_CONTENT_W - 440, align: 'right' },
      ],
      tableRows.length > 0 ? tableRows : [['Posted Supplier Adjustment', '-', '1', formatMoney(b.subtotal, ''), formatMoney(b.subtotal, '')]]
    );
    drawTotalsAndSignatures(doc, y, [
      ...rowsIf(isForeign, { label: `Foreign Total (${b.currencyCode})`, value: formatMoney(b.totalTxn, b.currencyCode) }),
      { label: 'Subtotal (Ex-Tax)', value: money(b.subtotal) },
      ...rowsIf(b.tax > 0, { label: taxLabel(d.org, 'Input Tax / GST'), value: money(b.tax) }),
      { label: 'Bill Total', value: money(b.total), bold: true },
      { label: 'Paid', value: money(b.paid) },
      ...rowsIf(b.credited > 0, { label: 'Supplier Credits', value: money(b.credited) }),
      { label: 'Payable Due', value: money(b.balanceDue), bold: true, accent: true },
    ], ['Prepared By', 'Store Verification', 'Approved By'], b.notes || undefined);
  });
}

export async function renderSupplierPaymentPdf(d: SupplierPaymentPdfDetail, template: VoucherPdfTemplate): Promise<Buffer> {
  const { fmtDate, money } = formatters(d.org);
  const p = d.payment;
  const isForeign = Boolean(p.currencyCode && p.currencyCode !== d.org.currency);
  const currencyMeta = isForeign ? `${p.currencyCode} @ ${p.exchangeRate}` : d.org.currency;

  if (template === 'mini80mm') {
    return renderThermalVoucher(d.org, 'SUPPLIER PAYMENT VOUCHER', p.voucherNo, fmtDate(p.paymentDate), safeText(d.supplier.name, d.supplier.accountNumber), [
      ['Paid From', `${p.bankCode} ${p.bankName}`],
      ...rowsIf<Pair>(isForeign, ['Foreign Paid', formatMoney(p.cashAmountTxn, p.currencyCode)]),
      ['Cash / Bank Paid', money(p.cashAmount)],
      ...rowsIf<Pair>(p.whtAmount > 0, ['WHT Withheld', money(p.whtAmount)]),
      ...rowsIf<Pair>(p.unallocated > 0, ['Unapplied Advance', money(p.unallocated)]),
      ...rowsIf<Pair>(p.notes, ['Notes', safeText(p.notes)]),
      ['TOTAL SETTLED', money(p.totalSettled)],
    ], 'Payment Voucher | TezAccount');
  }

  return renderPdfBuffer({ size: 'A4', margin: A4_MARGIN }, (doc) => {
    let y = drawA4Letterhead(doc, d.org, 'SUPPLIER PAYMENT', p.voucherNo, `Voucher: ${p.docType}`);

    y = drawPartyAndMetaBox(doc, y, 'Paid To Supplier', partyLines(d.supplier), [
      ['Payment Date', fmtDate(p.paymentDate)], ['Paid From Account', `${p.bankCode} ${p.bankName}`], ['Currency', currencyMeta],
    ]);
    const rows = d.allocations.map((a) => [a.billNumber, a.unitName, money(a.allocated)]);

    if (p.unallocated > 0 || rows.length === 0) {
      rows.push(['Advance / Unapplied Payment', 'Creditors Ledger (120101)', money(p.unallocated > 0 ? p.unallocated : p.totalSettled)]);
    }

    y = drawVectorTable(doc, y, allocationColumns('Supplier Bill #', 'Amount Paid'), rows);
    drawTotalsAndSignatures(doc, y, [
      ...rowsIf(isForeign, { label: `Foreign Payout (${p.currencyCode})`, value: formatMoney(p.cashAmountTxn, p.currencyCode) }),
      { label: 'Cash / Bank Paid', value: money(p.cashAmount) },
      ...rowsIf(p.realizedFxGainLoss !== 0, { label: 'Realized FX Gain / (Loss)', value: money(p.realizedFxGainLoss) }),
      ...rowsIf(p.whtAmount > 0, { label: 'WHT Withheld', value: money(p.whtAmount) }),
      { label: 'Total Settled', value: money(p.totalSettled), bold: true, accent: true },
    ], ['Prepared By', 'Authorized Signatory', 'Supplier Receiver'], p.notes || undefined);
  });
}
