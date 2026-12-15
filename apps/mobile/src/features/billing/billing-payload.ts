import {
  createCombinedInvoiceSchema,
  isWithinPgBigIntMinor,
  minorToDecimalString,
  previewSalesInvoiceSchema,
  recordTranchePaymentSchema,
  toMinor,
  type PreviewSalesInvoiceInput,
} from '@tezaccount/shared';
import type { CartLine } from '../pos/pos-cart';
import { CASH_ON_HAND } from './nominal-codes';

export const receiptModes = { Cash: 'cash', Bank: 'bank_transfer', Cheque: 'cheque' } as const;

export type ReceiptMode = keyof typeof receiptModes;

interface PaymentDraft {
  customerId: string;
  invoiceId?: string;
  amountMinor: bigint;
  paymentDate: string;
  mode: ReceiptMode;
  account: string;
  reference: string;
}

export function billingAmount(text: string): bigint | null {
  const value = text.trim();

  if (!/^(?:\d{1,17}|\d{1,3}(?:,\d{3}){1,5})(?:\.\d{1,2})?$/.test(value)) {
    return null;
  }

  const amount = toMinor(value);

  return isWithinPgBigIntMinor(amount) ? amount : null;
}

export function invoicePreview(customerId: string, invoiceDate: string, cart: readonly CartLine[]) {
  return previewSalesInvoiceSchema.parse({
    customerId,
    invoiceDate,
    lines: cart.map(({ productId, qty }) => ({ productId, qty, taxRatePct: 0 })),
  });
}

export function invoicePayload(draft: PreviewSalesInvoiceInput, totalMinor: bigint, cashMinor: bigint) {
  if (cashMinor < 0n || cashMinor > totalMinor) {
    throw new Error('Enter cash between zero and the invoice total.');
  }

  return createCombinedInvoiceSchema.parse({
    ...draft,
    expectedTotalMinor: totalMinor.toString(),
    ...(cashMinor > 0n ? { inlineReceipt: { amountMajor: minorToDecimalString(cashMinor), paymentMode: 'cash' } } : {}),
  });
}

export function paymentPayload(draft: PaymentDraft) {
  const bank = draft.account.trim();
  const reference = draft.reference.trim();

  if (draft.amountMinor <= 0n) {
    throw new Error('Enter an amount above zero.');
  }

  if (draft.mode !== 'Cash' && (!bank || bank === CASH_ON_HAND)) {
    throw new Error('Choose a bank account.');
  }

  return recordTranchePaymentSchema.parse({
    customerId: draft.customerId,
    paymentDate: draft.paymentDate,
    amountMinor: draft.amountMinor.toString(),
    paymentMode: receiptModes[draft.mode],
    ...(draft.invoiceId ? { invoiceId: draft.invoiceId } : {}),
    ...(draft.mode !== 'Cash' ? { bankAccountCode: bank } : {}),
    ...(reference ? { reference } : {}),
  });
}
