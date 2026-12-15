import { z } from 'zod';
import { requestJson } from '../../core/http-client';
import type { PosCheckoutPayload } from './pos-checkout-payload';

const checkoutResponseSchema = z.object({ receipt: z.object({ invoiceNumber: z.string() }) });

export async function submitCheckout(payload: PosCheckoutPayload): Promise<{ invoiceNumber: string }> {
  const result = await requestJson('/api/pos/checkout', checkoutResponseSchema, {
    method: 'POST',
    body: payload,
    headers: { 'Idempotency-Key': payload.clientOfflineId },
    timeoutMs: 30_000,
  });

  return { invoiceNumber: result.receipt.invoiceNumber };
}
