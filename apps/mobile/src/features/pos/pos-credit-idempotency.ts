import { posCheckoutSchema } from '@tezaccount/shared';
import { z } from 'zod';
import { cartLineSchema, type CartLine } from './pos-cart';
import type { PosCheckoutPayload } from './pos-checkout-payload';
import { isNamedPosCustomer, type PosCustomer, type PosPricingState } from './pos-pricing';
import type { NewSale } from './pos-queue';

export const pendingCreditSchema = z.object({
  id: z.string().min(4).max(96),
  createdAt: z.number(),
  payload: z.custom<PosCheckoutPayload>((value) => posCheckoutSchema.safeParse(value).success, 'Stored credit sale is not valid'),
  lines: z.array(cartLineSchema),
  totalMinor: z.string().regex(/^\d+$/),
  tenderedMinor: z.string().regex(/^\d+$/),
  customerName: z.string().min(1),
  priceListName: z.string().nullable(),
  ambiguous: z.boolean(),
});

export type PendingCreditSubmission = z.infer<typeof pendingCreditSchema>;

export function createPendingCreditSubmission(params: {
  id: string;
  createdAt: number;
  payload: PosCheckoutPayload;
  lines: readonly CartLine[];
  totalMinor: string;
  tenderedMinor: string;
  customerName: string;
  priceListName: string | null;
}): PendingCreditSubmission {
  return pendingCreditSchema.parse({ ...params, lines: [...params.lines], ambiguous: false });
}

export function markPendingAmbiguous(submission: PendingCreditSubmission): PendingCreditSubmission {
  return submission.ambiguous ? submission : { ...submission, ambiguous: true };
}

export function shouldShowPendingCreditBanner(
  pending: Pick<PendingCreditSubmission, 'ambiguous'> | null,
  submitting: boolean
): boolean {
  if (!pending) {
    return false;
  }

  return pending.ambiguous || !submitting;
}

export function pendingToSyncedSale(submission: PendingCreditSubmission): NewSale {
  return {
    id: submission.id,
    createdAt: submission.createdAt,
    payload: submission.payload,
    lines: submission.lines,
    totalMinor: submission.totalMinor,
    tenderedMinor: submission.tenderedMinor,
    customerName: submission.customerName,
    priceListName: submission.priceListName,
    saleType: 'credit',
  };
}

export function assertCreditSaleReady(params: {
  online: boolean;
  creditAllowed: boolean;
  pricingState: PosPricingState;
  customer: PosCustomer | null;
}): asserts params is { online: true; creditAllowed: true; pricingState: 'ready'; customer: PosCustomer } {
  if (!params.online) {
    throw new Error('Connect to the internet to complete a credit sale');
  }

  if (!params.creditAllowed) {
    throw new Error('Credit sales via POS are disabled in organization settings');
  }

  if (params.pricingState !== 'ready') {
    throw new Error('Wait for prices to update before completing this sale');
  }

  if (!isNamedPosCustomer(params.customer)) {
    throw new Error('Select a named customer for a credit sale');
  }
}
