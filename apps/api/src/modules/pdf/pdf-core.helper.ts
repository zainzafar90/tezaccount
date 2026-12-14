import PDFDocument from 'pdfkit';
import type { DisplayDateFormat } from '@tezaccount/shared';

export type PdfDoc = PDFKit.PDFDocument;

export interface OrgLetterhead {
  name: string;
  legalName: string;
  ntn: string;
  stn: string;
  phone: string;
  email: string;
  address: string;
  currency: string;
  fiscalMode: string;
  fbrPosId: string;
  dateFormat?: DisplayDateFormat;
}

export interface TableCol {
  label: string;
  width: number;
  align?: 'left' | 'right' | 'center';
}

export const A4_MARGIN = 36;
export const A4_CONTENT_W = 595.28 - A4_MARGIN * 2;
export const THERMAL_80MM_W = 226.77;
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_THERMAL_H = 14000;
const MONEY_FMT = new Intl.NumberFormat('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PLAIN_ASCII_RE = /^[\x20-\x7E]*$/;

export function taxLabel(org: Pick<OrgLetterhead, 'ntn' | 'stn'>, registeredLabel: string): string {
  return org.ntn || org.stn ? registeredLabel : 'Tax';
}

export function safeText(raw: string | number | null | undefined, fallback = ''): string {
  if (raw === null || raw === undefined) {
    return fallback;
  }

  const str = String(raw);

  if (PLAIN_ASCII_RE.test(str)) {
    return str.trim() || fallback;
  }

  const cleaned = str
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[—–]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/·/g, '|')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .trim();

  return cleaned || fallback;
}

export function formatMoney(amount: number, currency = 'PKR'): string {
  const abs = MONEY_FMT.format(Math.abs(amount));
  const prefix = currency ? `${currency} ` : '';

  return amount < 0 ? `-${prefix}${abs}` : `${prefix}${abs}`;
}

function sanitizeFilename(raw: string): string {
  return raw.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'document';
}

export function buildPdfHeaders(filenameBase: string, download: boolean): Record<string, string> {
  const clean = sanitizeFilename(filenameBase);
  const disposition = download ? 'attachment' : 'inline';

  return {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `${disposition}; filename="${clean}.pdf"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  };
}

export function sendPdf(bytes: Buffer, filenameBase: string, download = false, cacheControl = 'private, no-store'): Response {
  return new Response(new Uint8Array(bytes), { status: 200, headers: { ...buildPdfHeaders(filenameBase, download), 'Cache-Control': cacheControl } });
}

export function renderPdfBuffer(
  options: PDFKit.PDFDocumentOptions,
  draw: (doc: PdfDoc) => unknown
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ compress: true, ...options });
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    doc.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;

      if (totalBytes > MAX_PDF_BYTES) {
        doc.destroy(new Error('PDF document exceeded maximum safe size'));

        return;
      }

      chunks.push(chunk);
    });
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const drawThenEnd = async () => {
      await draw(doc);

      if (!doc.destroyed) {
        doc.end();
      }
    };

    drawThenEnd().catch(reject);
  });
}

export function measureThermalHeight(drawMeasure: (doc: PdfDoc) => number): number {
  const probe = new PDFDocument({ size: [THERMAL_80MM_W, MAX_THERMAL_H], margin: 0 });
  const needed = Math.ceil(drawMeasure(probe)) + 16;

  return Math.min(MAX_THERMAL_H, Math.max(180, needed));
}
