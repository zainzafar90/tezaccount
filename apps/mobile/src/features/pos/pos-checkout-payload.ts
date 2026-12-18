import { minorToDecimalString, posCheckoutSchema, type MinorUnits, type PosQuote } from '@tezaccount/shared';
import type { CartLine } from './pos-cart';

export interface PosCheckoutPayload {
  saleDate: string;
  saleType?: 'paid' | 'credit';
  customerId?: string;
  priceListId?: string | null;
  overrideCreditLimit?: boolean;
  paymentMode: 'cash';
  tenderedMajor?: string;
  clientOfflineId: string;
  acceptedQuote: PosQuote;
  capturedOffline?: true;
  lines: Array<{ productId: string; qty: number; taxRatePct: number }>;
}

interface CheckoutBaseInput {
  lines: readonly CartLine[];
  quote: PosQuote;
  saleDate: string;
  clientOfflineId: string;
  priceListId?: string | null;
}

export interface PaidCheckoutInput extends CheckoutBaseInput {
  saleType?: 'paid';
  customerId?: string;
  tenderedMinor: MinorUnits;
  capturedOffline: boolean;
}

export interface CreditCheckoutInput extends CheckoutBaseInput {
  saleType: 'credit';
  customerId: string;
  paidNowMinor: MinorUnits;
  overrideCreditLimit?: boolean;
}

export type CheckoutInput = PaidCheckoutInput | CreditCheckoutInput;

export function localIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${date.getFullYear()}-${month}-${day}`;
}

export function buildCheckoutPayload(input: CheckoutInput): PosCheckoutPayload {
  const totalMinor = BigInt(input.quote.totalMinor);

  if (totalMinor <= 0n) {
    throw new Error('Sale total must be greater than zero');
  }

  let payload: PosCheckoutPayload;

  if (input.saleType === 'credit') {
    if (!input.customerId.trim()) {
      throw new Error('Select a named customer for a credit sale');
    }

    if (input.paidNowMinor < 0n) {
      throw new Error('Cash received cannot be negative');
    }

    if (input.paidNowMinor >= totalMinor) {
      throw new Error('Full amount received — switch to Cash instead');
    }

    payload = {
      saleDate: input.saleDate,
      saleType: 'credit',
      customerId: input.customerId,
      ...(input.priceListId !== undefined ? { priceListId: input.priceListId } : {}),
      ...(input.overrideCreditLimit ? { overrideCreditLimit: true } : {}),
      paymentMode: 'cash',
      ...(input.paidNowMinor > 0n ? { tenderedMajor: minorToDecimalString(input.paidNowMinor) } : {}),
      clientOfflineId: input.clientOfflineId,
      acceptedQuote: input.quote,
      lines: input.lines.map((line) => ({ productId: line.productId, qty: line.qty, taxRatePct: 0 })),
    };
  } else {
    if (input.tenderedMinor < totalMinor) {
      throw new Error('Cash received is less than the sale total');
    }

    payload = {
      saleDate: input.saleDate,
      ...(input.customerId ? { customerId: input.customerId } : {}),
      ...(input.priceListId !== undefined ? { priceListId: input.priceListId } : {}),
      paymentMode: 'cash',
      tenderedMajor: minorToDecimalString(input.tenderedMinor),
      clientOfflineId: input.clientOfflineId,
      acceptedQuote: input.quote,
      ...(input.capturedOffline ? { capturedOffline: true as const } : {}),
      lines: input.lines.map((line) => ({ productId: line.productId, qty: line.qty, taxRatePct: 0 })),
    };
  }

  const parsed = posCheckoutSchema.safeParse(payload);

  if (!parsed.success) {
    throw new Error(`Sale is not valid: ${parsed.error.issues[0]?.message ?? 'unknown field'}`);
  }

  return payload;
}
