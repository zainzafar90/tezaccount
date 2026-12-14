import { computeStrictCarryingRelief } from '@tezaccount/accounting-core';
import {
  CURRENCY_BY_CODE, minorToDecimalString, mulBps, mulQtyMinor, pctToBps, toMinor,
  type BillDraft, type DocumentDraftPayload, type GoodsReceiptDraft,
} from '@tezaccount/shared';
import type { PurchaseOrderDto } from './purchases.types';

export interface GoodsReceipt {
  id: string;
  number: string;
  date: string;
  notes: string | null;
  status: 'received' | 'voided';
  allowed: ('BILL' | 'VOID')[];
  lines: Array<{
    id: string;
    orderLineId: string;
    qty: number;
    qtyBilled: number;
    qtyOpen: number;
    openTxnMinor?: string;
    lotCode: string;
    serialNumber: string | null;
    bills: Array<{ number: string; qty: number; status: string }>;
  }>;
}

export type GoodsForm = { kind: 'receive' } | { kind: 'bill'; note: GoodsReceipt };

export interface ReceiptDraft {
  source: PurchaseOrderDto['lines'][number];
  received?: GoodsReceipt['lines'][number];
  max: number;
  qty: string;
  lotCode: string;
  serialNumber: string;
  expiry: string;
  warrantyUntil: string;
  tax: string;
}

export function goodsDraft(order: PurchaseOrderDto, form: GoodsForm): ReceiptDraft[] {
  const lines: ReceiptDraft[] = [];
  const blank = { lotCode: '', serialNumber: '', expiry: '', warrantyUntil: '', tax: '0' };

  if (form.kind === 'receive') {
    for (const source of order.lines) {
      const max = Number((source.qtyOrdered - source.qtyReceived).toFixed(4));

      if (source.isStock && max > 0) {
        lines.push({ ...blank, source, max, qty: String(max) });
      }
    }
  } else {
    for (const received of form.note.lines) {
      const source = order.lines.find(l => l.id === received.orderLineId);

      if (source && received.qtyOpen > 0) {
        lines.push({ ...blank, source, received, max: received.qtyOpen, qty: String(received.qtyOpen) });
      }
    }
  }

  return lines;
}

export function receiptDraftTotal(rows: ReceiptDraft[]): bigint | null {
  let total = 0n;

  for (const row of rows) {
    const qty = Number(row.qty);

    if (qty === 0 && !(row.serialNumber.trim() || row.lotCode.trim() || row.expiry || row.warrantyUntil)) {
      continue;
    }

    if (!Number.isFinite(qty) || qty <= 0 || qty > row.max || Number(qty.toFixed(4)) !== qty
      || ((row.serialNumber.trim() || row.received?.serialNumber) && qty !== 1)) {
      return null;
    }

    let amount = mulQtyMinor(qty, BigInt(row.source.unitCostMinor));

    if (row.received) {
      const open = BigInt(row.received.openTxnMinor ?? '0');

      if (open < 1n || (qty < row.max && open === 1n)) {
        return null;
      }

      amount = computeStrictCarryingRelief({
        settledTxnMinor: toMinor(qty, 4), remainingTxnMinor: toMinor(row.max, 4),
        remainingBaseMinor: open, label: 'Goods Receipt Note',
      });
    }

    if (amount <= 0n || !Number.isFinite(Number(row.tax)) || Number(row.tax) < 0 || Number(row.tax) > 100) {
      return null;
    }

    total += amount + mulBps(amount, pctToBps(Number(row.tax)));
  }

  return total;
}

interface FormValues {
  date: string;
  notes: string;
  dueDate: string;
  reference: string;
  rows: ReceiptDraft[];
}

export function saveReceiptFields(order: PurchaseOrderDto, form: GoodsForm, values: FormValues): GoodsReceiptDraft | BillDraft {
  const source = { sourcePoId: order.id, supplierId: order.supplierId };
  const { date, notes, dueDate, reference, rows } = values;

  if (form.kind === 'receive') {
    return {
      ...source, kind: 'goods_receipt', date, notes,
      lines: rows.map(({ source: line, qty, lotCode, serialNumber, expiry, warrantyUntil }) => ({
        orderLineId: line.id, expectedReceived: line.qtyReceived, qty, lotCode, serialNumber, expiry, warrantyUntil,
      })),
    };
  }

  const digits = CURRENCY_BY_CODE.get(order.currencyCode)?.minorDigits ?? 2;

  return {
    ...source, kind: 'bill', hdr: { billDate: date, notes, dueDate, reference },
    receipt: {
      id: form.note.id,
      lines: rows.flatMap(row => row.received ? [{ id: row.received.id, expectedBilled: row.received.qtyBilled }] : []),
    },
    fxFields: { currencyCode: order.currencyCode, exchangeRate: order.exchangeRate, shipmentRef: '' },
    prodRows: rows.map(({ source: line, qty, tax, received }) => ({
      key: received?.id ?? line.id, productId: line.productId, qty, taxRatePct: tax, lotCode: '', warrantyDays: '',
      unitCost: minorToDecimalString(BigInt(line.unitCostMinor), digits),
    })),
    expRows: [], settlement: 'later', pay: { amount: '', bank: '', mode: 'cash' },
  };
}

export function resumeReceiptFields(order: PurchaseOrderDto, form: GoodsForm, saved: DocumentDraftPayload): FormValues | null {
  if ((saved.kind !== 'goods_receipt' && saved.kind !== 'bill') || saved.sourcePoId !== order.id || saved.supplierId !== order.supplierId) {
    return null;
  }

  const rows = goodsDraft(order, form);

  if (form.kind === 'receive' && saved.kind === 'goods_receipt' && rows.length === saved.lines.length) {
    for (const row of rows) {
      const line = saved.lines.find(l => l.orderLineId === row.source.id && l.expectedReceived === row.source.qtyReceived);

      if (!line) {
        return null;
      }

      Object.assign(row, { qty: line.qty, lotCode: line.lotCode, serialNumber: line.serialNumber, expiry: line.expiry, warrantyUntil: line.warrantyUntil });
    }

    return { rows, date: saved.date, notes: saved.notes, dueDate: '', reference: '' };
  }

  if (form.kind === 'bill' && saved.kind === 'bill' && form.note.id === saved.receipt?.id && rows.length === saved.receipt.lines.length) {
    for (const row of rows) {
      const line = saved.prodRows.find(l => l.key === row.received?.id && l.productId === row.source.productId);
      const expected = saved.receipt.lines.find(l => l.id === row.received?.id);

      if (!line || !expected || expected.expectedBilled !== row.received?.qtyBilled) {
        return null;
      }

      row.qty = line.qty;
      row.tax = line.taxRatePct;
    }

    return { rows, date: saved.hdr.billDate, notes: saved.hdr.notes, dueDate: saved.hdr.dueDate, reference: saved.hdr.reference };
  }

  return null;
}
