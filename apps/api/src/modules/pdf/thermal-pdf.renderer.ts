import { formatDisplayDate } from '@tezaccount/shared';
import type { getSalesInvoiceDetail } from '../sales/sales-invoice-detail.query.js';
import {
  THERMAL_80MM_W,
  formatMoney,
  measureThermalHeight,
  renderPdfBuffer,
  safeText,
  taxLabel,
  type OrgLetterhead,
  type PdfDoc,
} from './pdf-core.helper.js';

export type SalesInvoicePdfDetail = Awaited<ReturnType<typeof getSalesInvoiceDetail>>;

const M = 10;
const W = THERMAL_80MM_W - M * 2;

export function renderThermalPdf(draw: (doc: PdfDoc) => number): Promise<Buffer> {
  const height = measureThermalHeight(draw);

  return renderPdfBuffer({ size: [THERMAL_80MM_W, height], margin: 0 }, draw);
}

export function drawThermalSeparator(doc: PdfDoc): void {
  doc.moveTo(M, doc.y + 3).lineTo(M + W, doc.y + 3).dash(2, { space: 2 }).strokeColor('#71717a').stroke().undash();
  doc.y += 7;
}

export function drawThermalTwoCol(
  doc: PdfDoc,
  leftText: string,
  rightText: string,
  opts?: { bold?: boolean; leftFont?: string; rightFont?: string; size?: number }
): void {
  const size = opts?.size ?? 7.5;
  const leftW = W * 0.54;
  const rightW = W - leftW;
  const leftFont = opts?.leftFont ?? (opts?.bold ? 'Helvetica-Bold' : 'Helvetica');
  const rightFont = opts?.rightFont ?? (opts?.bold ? 'Courier-Bold' : 'Courier');
  const lt = safeText(leftText);
  const rt = safeText(rightText);

  doc.font(leftFont).fontSize(size);
  const lh = doc.heightOfString(lt, { width: leftW });

  doc.font(rightFont).fontSize(size);
  const rh = doc.heightOfString(rt, { width: rightW });
  const rowH = Math.max(lh, rh);

  if (doc.y + rowH > doc.page.height - 12) {
    doc.addPage({ size: [THERMAL_80MM_W, doc.page.height], margin: 0 });
    doc.y = 10;
  }

  const yNow = doc.y;

  doc.font(leftFont).fontSize(size).fillColor('#18181b').text(lt, M, yNow, { width: leftW });
  doc.font(rightFont).fontSize(size).fillColor('#09090b').text(rt, M + leftW, yNow, { width: rightW, align: 'right' });
  doc.y = yNow + rowH + 2;
}

export function drawThermalHeading(doc: PdfDoc, org: OrgLetterhead, contact: string, title: string): void {
  doc.fillColor('#09090b').font('Helvetica-Bold').fontSize(10.5).text(safeText(org.name, 'TezAccount'), M, 10, { width: W, align: 'center' });
  doc.font('Helvetica').fontSize(7.5).fillColor('#3f3f46');

  if (org.address) {
    doc.text(safeText(org.address), M, doc.y + 1, { width: W, align: 'center' });
  }

  if (contact) {
    doc.text(safeText(contact), M, doc.y + 1, { width: W, align: 'center' });
  }

  drawThermalSeparator(doc);
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#09090b').text(title, M, doc.y, { width: W, align: 'center' });
  doc.font('Courier').fontSize(7.5).fillColor('#18181b');
}

export function drawThermalLines(doc: PdfDoc, lines: string[], gap: number): void {
  lines.forEach((line, idx) => doc.text(safeText(line), M, doc.y + (idx ? 1 : gap), { width: W }));
}

export function drawThermalItem(doc: PdfDoc, reserve: number, name: string, qtyRate: string, total: string): void {
  if (doc.y + reserve > doc.page.height - 14) {
    doc.addPage({ size: [THERMAL_80MM_W, doc.page.height], margin: 0 });
    doc.y = 10;
  }

  doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#09090b').text(name, M, doc.y, { width: W });
  drawThermalTwoCol(doc, qtyRate, total, { leftFont: 'Courier', rightFont: 'Courier-Bold' });
}

export function drawThermalFooter(doc: PdfDoc, text: string, gap: number, size = 7): void {
  doc.font('Helvetica').fontSize(size).fillColor('#52525b').text(text, M, doc.y + gap, { width: W, align: 'center' });
}

export function renderThermalVoucher(
  org: OrgLetterhead,
  title: string,
  voucherNo: string,
  date: string,
  partyName: string,
  rows: Array<[string, string]>,
  footerNote: string
): Promise<Buffer> {
  return renderThermalPdf((doc) => {
    doc.fillColor('#09090b').font('Helvetica-Bold').fontSize(10).text(safeText(org.name, 'TezAccount'), M, 10, { width: W, align: 'center' });

    if (org.phone) {
      doc.font('Helvetica').fontSize(7.5).fillColor('#52525b').text(safeText(org.phone), M, doc.y + 1, { width: W, align: 'center' });
    }

    drawThermalSeparator(doc);
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#09090b').text(safeText(title), M, doc.y, { width: W, align: 'center' });
    doc.font('Courier').fontSize(7.5).fillColor('#18181b');
    drawThermalLines(doc, [`Voucher: ${voucherNo} | Date: ${date}`, `Party: ${partyName}`], 2);
    drawThermalSeparator(doc);

    for (const [k, v] of rows) {
      drawThermalTwoCol(doc, k, v);
    }

    drawThermalSeparator(doc);
    drawThermalFooter(doc, safeText(footerNote), 2);

    return doc.y;
  });
}

export function printedLotCode(line: SalesInvoicePdfDetail['lines'][number]) {
  return line.serialNumber?.trim().toLowerCase() === line.lotCode.trim().toLowerCase() ? '' : line.lotCode;
}

function drawThermalInvoice(doc: PdfDoc, d: SalesInvoicePdfDetail): number {
  const fmtDate = (iso: string | null | undefined) => formatDisplayDate(iso, d.org.dateFormat);
  const money = (amount: number) => formatMoney(amount, d.org.currency);
  const contact = [d.org.phone, d.org.ntn && `NTN: ${d.org.ntn}`].filter(Boolean).join(' | ');

  drawThermalHeading(doc, d.org, contact, d.invoice.docType === 'SC' ? 'SALES CREDIT NOTE' : 'SALES INVOICE / RECEIPT');
  drawThermalLines(doc, [`Doc #: ${d.invoice.invoiceNumber}  Date: ${fmtDate(d.invoice.invoiceDate)}`, `Party: ${safeText(d.customer.name, d.customer.accountNumber)}`], 2);
  drawThermalSeparator(doc);

  for (const line of d.lines) {
    drawThermalItem(doc, 34, safeText(line.productName, line.productCode || 'Item'), `${line.qty} x ${formatMoney(line.unitPrice, '')}`, formatMoney(line.lineTotal, ''));

    if (line.serialNumber) {
      doc.font('Courier').fontSize(7).text(safeText('S/N ' + line.serialNumber), M, doc.y, { width: W });
    }

    if (line.claimExpiresAt) {
      const lot = printedLotCode(line);

      doc.font('Helvetica').fontSize(6.5).fillColor('#047857').text(safeText(`Warranty until ${fmtDate(line.claimExpiresAt)}${lot ? ` | Lot ${lot}` : ''}`), M, doc.y, { width: W });
    }

    doc.y += 2;
  }

  drawThermalSeparator(doc);
  drawThermalTwoCol(doc, 'Subtotal', money(d.invoice.subtotal));

  if (d.invoice.discount > 0) {
    drawThermalTwoCol(doc, 'Discount', `-${money(d.invoice.discount)}`);
  }

  if (d.invoice.tax > 0) {
    drawThermalTwoCol(doc, taxLabel(d.org, 'GST / Tax'), money(d.invoice.tax));
  }

  drawThermalTwoCol(doc, 'NET TOTAL', money(d.invoice.total), { bold: true, size: 8.5 });
  drawThermalTwoCol(doc, d.invoice.credited > 0 ? 'Paid / Credited' : 'Paid', money(d.invoice.paid + d.invoice.credited));
  drawThermalTwoCol(doc, 'Balance Due', money(d.invoice.balanceDue), { bold: true, size: 8.5 });

  if (d.invoice.notes) {
    doc.font('Helvetica').fontSize(7).fillColor('#3f3f46').text(safeText(`Notes: ${d.invoice.notes}`), M, doc.y + 3, { width: W });
  }

  drawThermalSeparator(doc);

  if (d.org.fiscalMode !== 'off') {
    const fbrText = `FBR ${d.org.fiscalMode.toUpperCase()}${d.org.fbrPosId ? ` | POS ${d.org.fbrPosId}` : ''}${d.invoice.fbrInvoiceNumber ? ` | #${d.invoice.fbrInvoiceNumber}` : ''}`;

    doc.font('Helvetica-Bold').fontSize(7).fillColor('#047857').text(safeText(fbrText), M, doc.y, { width: W, align: 'center' });
  }

  drawThermalFooter(doc, 'Thank you for your business! Powered by TezAccount', 3);

  return doc.y;
}

export function renderThermalSalesInvoicePdf(d: SalesInvoicePdfDetail): Promise<Buffer> {
  return renderThermalPdf((doc) => drawThermalInvoice(doc, d));
}
