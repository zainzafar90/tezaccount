import { describe, expect, it } from 'vitest';
import { invoiceDetails, invoiceLineFacts } from './invoice-detail-facts';
import {
  invoiceDetailSchema, invoicesSchema, invoiceStatus, nextSalesOffset,
  receiptBadge, receiptsSchema, salesPath, type InvoiceRow,
} from './sales-register';

const invoice: InvoiceRow = {
  id: 'i1',
  docType: 'SI',
  invoiceNumber: 'INV-02',
  invoiceDate: '2026-12-15',
  customerName: 'Ali',
  reference: 'POS:mobile-a',
  total: 150,
  totalMinor: '15025',
  balanceDue: 50,
  balanceDueMinor: '5025',
  status: 'partially_paid',
};

describe('Sales register queries', () => {
  it('scopes SI and SC queries and safely encodes search and customer filters', () => {
    const url = salesPath({ kind: 'invoices', status: 'Open', customerId: 'c1', q: '  A&B + 42  ' }, 25);
    const { pathname, searchParams } = new URL(url, 'https://example.org');

    expect(pathname).toBe('/api/sales/invoices');
    expect(Object.fromEntries(searchParams)).toEqual({
      slim: '1', limit: '25', offset: '25', q: 'A&B + 42', customerId: 'c1', statusFilter: 'open', docType: 'SI',
    });
    expect(salesPath({ kind: 'invoices', status: 'Paid' }, 0)).toContain('statusFilter=paid');
    expect(salesPath({ kind: 'invoices', status: 'Credits' }, 0)).toContain('docType=SC&statusFilter=all');
    expect(salesPath({ kind: 'invoices', q: '   ' }, 0)).not.toContain('q=');
  });

  it('scopes POS by reference and both business dates', () => {
    const pos = { dateFrom: '2026-12-09', dateTo: '2026-12-15' };
    const path = salesPath({ kind: 'invoices', pos }, 50);

    expect(path).toContain('statusFilter=all&docNo=POS&dateFrom=2026-12-09&dateTo=2026-12-15');
  });

  it('omits invoice filters for receipts and bounds searching', () => {
    const url = salesPath({ kind: 'receipts', q: 'a'.repeat(130), customerId: 'c1', status: 'Open' }, 0);
    const { pathname, searchParams } = new URL(url, 'https://example.org');

    expect(pathname).toBe('/api/sales/receipts');
    expect(Object.fromEntries(searchParams)).toEqual({
      slim: '1', limit: '25', offset: '0', customerId: 'c1', q: 'a'.repeat(120),
    });
  });
});

describe('Sales register responses', () => {
  it('paginates by returned rows and trusts exact totals', () => {
    const page = invoicesSchema.parse({ totalInvoices: 3, totalOpen: 50, totalOpenMinor: '5025', invoices: [invoice] });

    expect(page.amount).toBe(5025n);
    expect(nextSalesOffset(page, 1)).toBe(2);
    expect(nextSalesOffset(page, 2)).toBeUndefined();
    expect(nextSalesOffset({ ...page, items: [] }, 1)).toBeUndefined();
    expect(invoiceStatus(invoice)).toEqual({ due: 5025n, open: true, total: 15025n, label: 'PKR 50.25 due', tone: 'warn' });
  });

  it('accepts major units, credit notes and excludes paid and voided invoices from collection', () => {
    const paid = { ...invoice, balanceDue: 0, balanceDueMinor: undefined, totalMinor: null };

    expect(invoiceStatus(paid)).toEqual({ due: 0n, open: false, total: 15000n, label: 'Paid', tone: 'ok' });
    expect(invoiceStatus({ ...invoice, status: 'voided' })).toMatchObject({ open: false, label: 'Voided', tone: 'danger' });
    expect(invoiceStatus({ ...invoice, docType: 'SC', status: 'approved' })).toMatchObject({ open: false, label: 'Credit note', tone: 'info' });
    expect(invoiceStatus({ ...invoice, status: 'approved' }).open).toBe(true);
    expect(invoiceStatus({ ...invoice, status: 'draft' }).open).toBe(false);
  });

  it('reads Receipt totals and rich bank and allocation metadata', () => {
    const receipt = {
      id: 'r1', docType: 'SR', voucherNo: 'SR-20', receiptDate: '2026-12-15',
      paymentMode: 'bank_transfer', bankName: '1102 · Main Bank', customerName: 'Ali', status: 'posted',
      cashAmount: 100.25, whtAmount: 5, totalSettled: 105.25, allocatedInvoices: ['SI-1'],
    };
    const page = receiptsSchema.parse({ totalReceipts: 1, totalCollected: 100.25, receipts: [receipt] });

    expect(page).toEqual({ count: 1, amount: 10025n, items: [receipt] });
    expect(receiptsSchema.safeParse({ totalReceipts: 1, totalCollected: 0, receipts: [invoice] }).success).toBe(false);
  });

  it('keeps customer refunds in the Receipt register with their own label', () => {
    const receipt = {
      id: 'r1', docType: 'SR', voucherNo: 'SR-20', receiptDate: '2026-12-15',
      paymentMode: 'bank_transfer', customerName: 'Ali', status: 'posted', cashAmount: 100.25,
    } as const;
    const refund = { ...receipt, id: 'r2', docType: 'RSR', voucherNo: 'RSR-3', paymentMode: 'cash' } as const;
    const page = receiptsSchema.parse({ totalReceipts: 2, totalCollected: 100.25, receipts: [receipt, refund] });

    expect(page.items).toHaveLength(2);
    expect(receiptBadge(refund)).toEqual({ label: 'Refund', tone: 'warn' });
    expect(receiptBadge({ ...refund, status: 'voided' })).toEqual({ label: 'Voided', tone: 'danger' });
    expect(receiptBadge(receipt)).toMatchObject({ tone: 'ok' });
    expect(receiptsSchema.safeParse({ totalReceipts: 1, totalCollected: 0, receipts: [{ ...receipt, docType: 'XX' }] }).success).toBe(false);
  });

  it('parses rich SI and SC detail while stripping cost consumptions and private tokens', () => {
    const detail = {
      org: { currency: 'PKR' },
      hideCostAndMargin: false,
      invoice: {
        ...invoice, dueDate: '2026-12-30', notes: 'Deliver afternoon', priceListName: 'Dealer',
        fbrInvoiceNumber: 'FBR-99', subtotal: 160, paid: 100, tax: 0, credited: 0, discount: 9.75,
      },
      customer: { id: 'c1', name: 'Ali', phone: '', accountNumber: 'C-01', liveKhataToken: 'test' },
      lines: [{
        id: 'li1', productCode: 'LED-1', productName: 'LED Bulb', unitName: 'Lights',
        lotCode: 'LOT-9', serialNumber: 'SN-1', qty: 1, unitPrice: 160, lineTotal: 150.25, claimExpiresAt: '2027-12-15',
      }],
      slices: [{ unitName: 'Lights', original: 150.25, paid: 100, remaining: 50.25 }],
      journalLines: [{ code: '1200', account: 'AR', description: 'Sale', debit: 150.25, credit: 0 }],
      fifoConsumptions: [{ unitCost: 20 }],
    };
    const parsed = invoiceDetailSchema.parse(detail);

    expect(parsed).not.toHaveProperty('fifoConsumptions');
    expect(parsed.customer).not.toHaveProperty('liveKhataToken');
    expect(parsed.invoice.priceListName).toBe('Dealer');
    expect(parsed.lines[0]?.lotCode).toBe('LOT-9');
    expect(parsed.slices).toHaveLength(1);
    expect(parsed.journalLines).toHaveLength(1);
    const [firstLine] = parsed.lines;

    expect(firstLine ? invoiceLineFacts(firstLine, 'PKR', false).map((f) => f.label) : [])
      .toEqual(['Code', 'Lot', 'Serial', 'Warranty until']);
    expect(invoiceDetails(parsed.invoice, 'Lights')).toEqual([
      { label: 'Reference', value: 'POS:mobile-a' },
      { label: 'Price list', value: 'Dealer' },
      { label: 'FBR No.', value: 'FBR-99' },
      { label: 'Division', value: 'Lights' },
    ]);
    expect(invoiceDetailSchema.safeParse({ ...detail, invoice: { ...detail.invoice, docType: 'SC' } }).success).toBe(true);
    expect(invoiceDetailSchema.safeParse({ ...detail, invoice: { ...detail.invoice, docType: 'XX' } }).success).toBe(false);
  });
});
