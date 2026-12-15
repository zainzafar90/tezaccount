import { formatDisplayDate } from '@tezaccount/shared';
import type { SalesQuotationDetail } from '../sales/quotation-detail.query.js';
import { A4_CONTENT_W, A4_MARGIN, formatMoney, renderPdfBuffer, safeText, type PdfDoc } from './pdf-core.helper.js';
import {
  drawA4Letterhead,
  drawPartyAndMetaBox,
  drawTotalsAndSignatures,
  drawVectorTable,
  formatVoucherStatus,
} from './pdf-layout.helper.js';
import { drawThermalFooter, drawThermalHeading, drawThermalItem, drawThermalLines, drawThermalSeparator, drawThermalTwoCol, renderThermalPdf } from './thermal-pdf.renderer.js';

export type QuotationPdfTemplate = 'a4' | 'mini80mm' | 'urdu';

function drawThermalQuotationBody(doc: PdfDoc, d: SalesQuotationDetail): number {
  const fmtDate = (iso: string | null | undefined) => formatDisplayDate(iso, d.org.dateFormat);
  const lines = [`Quote #: ${d.quotation.docNumber}  Date: ${fmtDate(d.quotation.docDate)}`, d.quotation.reference ? `Doc No.: ${d.quotation.reference}` : '', `Party: ${safeText(d.customer.name, d.customer.accountNumber)}`];

  drawThermalHeading(doc, d.org, d.org.phone, 'SALES QUOTATION');
  drawThermalLines(doc, lines.filter(Boolean), 2);
  drawThermalSeparator(doc);

  for (const line of d.lines) {
    drawThermalItem(doc, 30, safeText(line.productName, line.productCode || 'Item'), `${line.qty} x ${formatMoney(line.unitPrice, '')}`, formatMoney(line.lineTotal, ''));
    doc.y += 2;
  }

  drawThermalSeparator(doc);
  drawThermalTwoCol(doc, 'Total Qty', String(d.quotation.totalQty));
  drawThermalTwoCol(doc, 'TOTAL ESTIMATE', formatMoney(d.quotation.total, d.org.currency), { bold: true, size: 8.5 });
  drawThermalSeparator(doc);
  drawThermalFooter(doc, 'Quotation only — stock & ledger remain unaffected until approved.', 0, 6.5);

  return doc.y + 12;
}

export async function renderSalesQuotationPdf(d: SalesQuotationDetail, template: QuotationPdfTemplate): Promise<Buffer> {
  if (template === 'mini80mm') {
    return renderThermalPdf((doc) => drawThermalQuotationBody(doc, d));
  }

  return renderPdfBuffer({ size: 'A4', margin: A4_MARGIN }, (doc) => {
    const isUrdu = template === 'urdu';
    const title = isUrdu ? 'SALES QUOTATION / TAKHMEENA' : 'SALES QUOTATION';
    let y = drawA4Letterhead(doc, d.org, title, d.quotation.docNumber, `Status: ${formatVoucherStatus(d.quotation.status)}`);

    y = drawPartyAndMetaBox(
      doc,
      y,
      isUrdu ? 'Banaam / Customer' : 'Quoted For Customer',
      [
        safeText(d.customer.name, d.customer.accountNumber),
        d.customer.accountNumber ? `Account #: ${d.customer.accountNumber}` : '',
        d.customer.phone ? `Phone: ${d.customer.phone}` : '',
        d.customer.address,
      ].filter(Boolean),
      [
        [isUrdu ? 'Tareekh / Date' : 'Quote Date', formatDisplayDate(d.quotation.docDate, d.org.dateFormat)],
        [isUrdu ? 'Miyaad / Valid Until' : 'Valid Until', formatDisplayDate(d.quotation.dueDate, d.org.dateFormat)],
        ['Doc No.', d.quotation.reference || '-'],
        ['Currency', d.org.currency],
      ]
    );

    const rows = d.lines.map((l, idx) => [
      String(idx + 1),
      safeText(l.productCode, '-'),
      safeText(l.productName, l.productCode || 'Item'),
      l.unitName,
      String(l.qty),
      formatMoney(l.unitPrice, ''),
      l.discountPct > 0 ? `${l.discountPct}%` : '-',
      formatMoney(l.lineTotal, ''),
    ]);

    y = drawVectorTable(
      doc,
      y,
      [
        { label: '#', width: 22 },
        { label: 'Code', width: 58 },
        { label: isUrdu ? 'Tafseel / Item' : 'Product / Item', width: 170 },
        { label: 'Division', width: 62 },
        { label: 'Qty', width: 42, align: 'right' },
        { label: 'Rate', width: 56, align: 'right' },
        { label: 'Disc', width: 38, align: 'right' },
        { label: isUrdu ? 'Raqam' : 'Amount', width: A4_CONTENT_W - 448, align: 'right' },
      ],
      rows
    );

    const note =
      d.quotation.notes ||
      'System-generated quotation. Inventory stock and customer ledger remain unaffected until approved into an invoice.';

    drawTotalsAndSignatures(
      doc,
      y,
      [
        { label: isUrdu ? 'Kul Miqdaar / Total Qty' : 'Total Qty', value: String(d.quotation.totalQty) },
        { label: isUrdu ? 'Kul Raqam / Grand Total' : 'Grand Total', value: formatMoney(d.quotation.total, d.org.currency), bold: true, accent: true },
      ],
      [isUrdu ? 'Tayyar Kuninda' : 'Prepared By', isUrdu ? 'Khareedar' : 'Customer Confirmation'],
      note
    );
  });
}
