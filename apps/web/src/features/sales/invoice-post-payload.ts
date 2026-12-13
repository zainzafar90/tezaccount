import { minorStringToBigInt, minorToDecimalString, minorToNumber, toMinor } from '@tezaccount/shared';
import type { InvoicePreviewLineInput } from './sales-preview.api';
import type { CreateFullSalesInvoicePayload, InvoiceReceiptInput } from './sales-register.api';
import { isSalesLineQtyOutOfRange, isValidSalesLineQty, parseExactDecimalInput, type SalesDraftLine } from './sales-lines/sales-line-draft.reducer';
import { planSettlement, type Settlement, type SettlementPlan } from './settlement-plan';

export function postableLines(lines: readonly SalesDraftLine[]): SalesDraftLine[] {
  return lines.filter((l) => l.productId && isValidSalesLineQty(l.qty));
}

export function buildInvoiceLines(lines: readonly SalesDraftLine[]): InvoicePreviewLineInput[] {
  return postableLines(lines).map((l) => {
    const rawPrice = l.unitPrice.trim();
    const normalizedPrice = rawPrice ? (parseExactDecimalInput(rawPrice) ?? rawPrice) : undefined;

    return {
      productId: l.productId,
      lotId: l.lotId || undefined,
      businessUnitId: l.businessUnitId || undefined,
      qty: Number(l.qty),
      unitPriceMajor: normalizedPrice,
      discountPct: l.discountPct.trim() ? Number(l.discountPct) : undefined,
      taxRatePct: Number(l.taxRatePct) || 0,
    };
  });
}

export function buildInlineReceipt(plan: SettlementPlan, notes?: string): CreateFullSalesInvoicePayload['inlineReceipt'] {
  if (plan.kind !== 'pay') {
    return undefined;
  }

  const trimmedNotes = notes?.trim() || undefined;

  return {
    amountMajor: plan.amountMajor,
    paymentMode: plan.paymentMode,
    bankAccountCode: plan.accountCode,
    ...(trimmedNotes ? { notes: trimmedNotes } : {}),
  };
}

export interface ReceiptDraft {
  id: string;
  mode: string;
  bank: string;
  amount: string;
  notes: string;
}

function amountMinor(raw: string) {
  const value = raw.trim();

  return /^\d+(\.\d{1,2})?$/.test(value) ? toMinor(value) : 0n;
}

export function receiptMinor(receipts: readonly ReceiptDraft[]) {
  return receipts.reduce((sum, row) => sum + amountMinor(row.amount), 0n);
}

export interface InvoicePostCheckInput {
  customerId: string;
  lines: readonly SalesDraftLine[];
  settlement: Settlement;
  receipts: readonly ReceiptDraft[];
  expectedTotalMinor?: string;
}

export type InvoicePostCheck =
  | { ok: true; payments: InvoiceReceiptInput[]; expectedTotalMinor: string }
  | { ok: false; errorKey: 'newInvoice.selectCustomerAndLine' | 'lines.qtyTooLarge' | 'inlineReceipt.selectBank' | 'newInvoice.totalUpdating' | 'inlineReceipt.invalidAmount' | 'inlineReceipt.excess' };

export function checkInvoicePost(input: InvoicePostCheckInput): InvoicePostCheck {
  if (input.lines.some((l) => l.productId && isSalesLineQtyOutOfRange(l.qty))) {
    return { ok: false, errorKey: 'lines.qtyTooLarge' };
  }

  const populated = input.lines.filter((l) => Boolean(l.productId));
  const hasInvalidLine = populated.some((l) => !isValidSalesLineQty(l.qty) || (l.unitPrice.trim() !== '' && !parseExactDecimalInput(l.unitPrice)));

  if (!input.customerId || populated.length === 0 || hasInvalidLine) {
    return { ok: false, errorKey: 'newInvoice.selectCustomerAndLine' };
  }

  const { expectedTotalMinor } = input;

  if (expectedTotalMinor === undefined) {
    return { ok: false, errorKey: 'newInvoice.totalUpdating' };
  }

  const payments: InvoiceReceiptInput[] = [];

  if (input.settlement === 'later') {
    return { ok: true, payments, expectedTotalMinor };
  }

  const split = input.receipts.length > 1;
  const totalMinor = minorStringToBigInt(expectedTotalMinor);

  for (const row of input.receipts) {
    if ((split || row.amount.trim()) && amountMinor(row.amount) <= 0n) {
      return { ok: false, errorKey: 'inlineReceipt.invalidAmount' };
    }

    const plan = planSettlement({
      settlement: input.settlement, typedAmount: row.amount.trim() || minorToDecimalString(totalMinor),
      total: minorToNumber(totalMinor), mode: row.mode, bank: row.bank,
    });

    if (plan.kind === 'missing-bank') {
      return { ok: false, errorKey: 'inlineReceipt.selectBank' };
    }

    const payment = buildInlineReceipt(plan, row.notes);

    if (payment) {
      payments.push(payment);
    }
  }

  if (split && receiptMinor(input.receipts) > totalMinor) {
    return { ok: false, errorKey: 'inlineReceipt.excess' };
  }

  return { ok: true, payments, expectedTotalMinor };
}
