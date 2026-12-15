import { minorToDecimalString, posCheckoutSchema, type MinorUnits, type PosQuote } from '@tezaccount/shared';
import type { CartLine } from './pos-cart';

export interface PosCheckoutPayload {
  saleDate: string;
  paymentMode: 'cash';
  tenderedMajor: string;
  clientOfflineId: string;
  acceptedQuote: PosQuote;
  capturedOffline?: true;
  lines: Array<{ productId: string; qty: number; taxRatePct: number }>;
}

export interface CheckoutInput {
  lines: readonly CartLine[];
  quote: PosQuote;
  tenderedMinor: MinorUnits;
  saleDate: string;
  clientOfflineId: string;
  capturedOffline: boolean;
}

export function localIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${date.getFullYear()}-${month}-${day}`;
}

export function buildCheckoutPayload(input: CheckoutInput): PosCheckoutPayload {
  if (input.tenderedMinor < BigInt(input.quote.totalMinor)) {
    throw new Error('Cash received is less than the sale total');
  }

  const payload: PosCheckoutPayload = {
    saleDate: input.saleDate,
    paymentMode: 'cash',
    tenderedMajor: minorToDecimalString(input.tenderedMinor),
    clientOfflineId: input.clientOfflineId,
    acceptedQuote: input.quote,
    ...(input.capturedOffline ? { capturedOffline: true as const } : {}),
    lines: input.lines.map((line) => ({ productId: line.productId, qty: line.qty, taxRatePct: 0 })),
  };
  const parsed = posCheckoutSchema.safeParse(payload);

  if (!parsed.success) {
    throw new Error(`Sale is not valid: ${parsed.error.issues[0]?.message ?? 'unknown field'}`);
  }

  return payload;
}
