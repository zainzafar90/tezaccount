import { ApiError } from '../../core/api-error';
import type { CheckoutReceiptRef } from './pos-checkout.api';
import type { PosCheckoutPayload } from './pos-checkout-payload';
import { dueSales, type QueueEvent, type QueuedSale } from './pos-queue';

const POST_IDEMPOTENCY_POS_CODES = new Set([
  'POS_QUOTE_CHANGED', 'INSUFFICIENT_STOCK', 'CREDIT_LIMIT_EXCEEDED', 'CREDIT_LIMIT_NOT_SET',
  'DISCOUNT_OVERRIDE_FORBIDDEN', 'PRICE_OVERRIDE_FORBIDDEN', 'PRICE_AND_DISCOUNT_OVERRIDE_FORBIDDEN',
  'DISCOUNT_EXCEEDS_SUBTOTAL', 'ZERO_TOTAL_PAID', 'ZERO_TOTAL_CREDIT_SALE', 'TENDER_SHORTFALL',
  'INSUFFICIENT_TENDER', 'TENDER_EXCEEDS_TOTAL', 'CREDIT_CUSTOMER_REQUIRED', 'CREDIT_REQUIRES_CUSTOMER',
  'CREDIT_FULL_TENDER', 'POS_CREDIT_DISABLED', 'INACTIVE_CUSTOMER', 'ARCHIVED_PRICE_LIST',
  'FOREIGN_SALES_UNSUPPORTED',
]);

export type CheckoutFailure = 'retry' | 'reject' | 'signed_out';

export interface FlushDeps {
  getSales: () => QueuedSale[];
  dispatch: (event: QueueEvent) => void;
  submit: (payload: PosCheckoutPayload) => Promise<CheckoutReceiptRef>;
  now: () => number;
}

export interface FlushResult {
  synced: number;
  rejected: number;
  stoppedBy: 'done' | 'offline' | 'signed_out';
}

export function classifyCheckoutFailure(error: unknown, ambiguous = false): CheckoutFailure {
  if (!(error instanceof ApiError) || error.kind !== 'http') {
    return 'retry';
  }

  if (error.status === 401) {
    return 'signed_out';
  }

  if (error.status === 412 || POST_IDEMPOTENCY_POS_CODES.has(error.apiCode ?? '')) {
    return 'reject';
  }

  if (ambiguous || error.status === 409 || error.status === 408 || error.status === 429 || error.status >= 500) {
    return 'retry';
  }

  return error.status >= 400 ? 'reject' : 'retry';
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown sync error';
}

export function postFlushInvalidations(result: FlushResult): { catalog: boolean; sales: boolean } {
  return {
    catalog: result.synced > 0 || result.rejected > 0,
    sales: result.synced > 0,
  };
}

export async function flushQueue(deps: FlushDeps): Promise<FlushResult> {
  const result: FlushResult = { synced: 0, rejected: 0, stoppedBy: 'done' };

  for (const sale of dueSales(deps.getSales(), deps.now())) {
    deps.dispatch({ type: 'start', id: sale.id });

    try {
      const receipt = await deps.submit(sale.payload);

      deps.dispatch({ type: 'succeeded', id: sale.id, invoiceNumber: receipt.invoiceNumber, invoiceId: receipt.invoiceId });
      result.synced += 1;
    } catch (error) {
      const failure = classifyCheckoutFailure(error);

      if (failure === 'reject') {
        deps.dispatch({ type: 'rejected', id: sale.id, reason: errorMessage(error) });
        result.rejected += 1;
        continue;
      }

      deps.dispatch({ type: 'retry', id: sale.id, error: errorMessage(error) });
      result.stoppedBy = failure === 'signed_out' ? 'signed_out' : 'offline';

      return result;
    }
  }

  return result;
}
