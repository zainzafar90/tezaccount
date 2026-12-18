import { posCheckoutSchema } from '@tezaccount/shared';
import { z } from 'zod';
import { cartLineSchema } from './pos-cart';
import type { PosCheckoutPayload } from './pos-checkout-payload';

const BASE_BACKOFF_MS = 5_000;
const MAX_BACKOFF_MS = 300_000;

const saleCoreSchema = z.object({
  id: z.string().min(4),
  createdAt: z.number(),
  payload: z.custom<PosCheckoutPayload>((value) => posCheckoutSchema.safeParse(value).success, 'Stored sale is not a valid checkout'),
  lines: z.array(cartLineSchema),
  totalMinor: z.string().regex(/^\d+$/),
  tenderedMinor: z.string().regex(/^\d+$/),
  customerName: z.string().optional(),
  priceListName: z.string().nullable().optional(),
  saleType: z.enum(['paid', 'credit']).optional(),
});

export const queuedSaleSchema = z.discriminatedUnion('status', [
  saleCoreSchema.extend({ status: z.literal('pending'), attempts: z.number().int().min(0), nextAttemptAt: z.number(), lastError: z.string().nullable() }),
  saleCoreSchema.extend({ status: z.literal('syncing'), attempts: z.number().int().min(0) }),
  saleCoreSchema.extend({ status: z.literal('synced'), invoiceId: z.string().uuid().optional(), invoiceNumber: z.string(), syncedAt: z.number() }),
  saleCoreSchema.extend({ status: z.literal('rejected'), reason: z.string(), rejectedAt: z.number() }),
]);

export type QueuedSale = z.infer<typeof queuedSaleSchema>;
export type NewSale = z.infer<typeof saleCoreSchema>;

export type QueueEvent =
  | { type: 'enqueue'; sale: NewSale }
  | { type: 'record_synced'; sale: NewSale; invoiceNumber: string; invoiceId?: string }
  | { type: 'start'; id: string }
  | { type: 'succeeded'; id: string; invoiceNumber: string; invoiceId?: string }
  | { type: 'retry'; id: string; error: string }
  | { type: 'rejected'; id: string; reason: string }
  | { type: 'dismiss'; id: string }
  | { type: 'recover' }
  | { type: 'prune'; keepSynced: number };

export class InvalidQueueTransitionError extends Error {
  constructor(event: string, status: string) {
    super(`Cannot ${event} a ${status} sale`);
    this.name = 'InvalidQueueTransitionError';
  }
}

export function backoffMs(attempts: number): number {
  return Math.min(BASE_BACKOFF_MS * 2 ** Math.max(attempts - 1, 0), MAX_BACKOFF_MS);
}

function core(sale: QueuedSale): NewSale {
  return {
    id: sale.id,
    createdAt: sale.createdAt,
    payload: sale.payload,
    lines: sale.lines,
    totalMinor: sale.totalMinor,
    tenderedMinor: sale.tenderedMinor,
    ...(sale.customerName !== undefined ? { customerName: sale.customerName } : {}),
    ...(sale.priceListName !== undefined ? { priceListName: sale.priceListName } : {}),
    ...(sale.saleType !== undefined ? { saleType: sale.saleType } : {}),
  };
}

function transition(sale: QueuedSale, event: QueueEvent, now: number): QueuedSale | null {
  switch (event.type) {
    case 'start':
      if (sale.status !== 'pending') {
        throw new InvalidQueueTransitionError('start', sale.status);
      }

      return { ...core(sale), status: 'syncing', attempts: sale.attempts + 1 };
    case 'succeeded':
      if (sale.status !== 'syncing') {
        throw new InvalidQueueTransitionError('complete', sale.status);
      }

      return {
        ...core(sale),
        status: 'synced',
        invoiceNumber: event.invoiceNumber,
        ...(event.invoiceId ? { invoiceId: event.invoiceId } : {}),
        syncedAt: now,
      };
    case 'retry':
      if (sale.status !== 'syncing') {
        throw new InvalidQueueTransitionError('retry', sale.status);
      }

      return { ...core(sale), status: 'pending', attempts: sale.attempts, nextAttemptAt: now + backoffMs(sale.attempts), lastError: event.error };
    case 'rejected':
      if (sale.status !== 'syncing') {
        throw new InvalidQueueTransitionError('reject', sale.status);
      }

      return { ...core(sale), status: 'rejected', reason: event.reason, rejectedAt: now };
    case 'dismiss':
      if (sale.status !== 'rejected') {
        throw new InvalidQueueTransitionError('dismiss', sale.status);
      }

      return null;
    default:
      return sale;
  }
}

function pruneSynced(sales: QueuedSale[], keepSynced: number): QueuedSale[] {
  const keepIds = new Set(
    sales
      .filter((sale) => sale.status === 'synced')
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, keepSynced)
      .map((sale) => sale.id)
  );

  return sales.filter((sale) => sale.status !== 'synced' || keepIds.has(sale.id));
}

export function queueReducer(sales: QueuedSale[], event: QueueEvent, now: number): QueuedSale[] {
  if (event.type === 'enqueue') {
    if (sales.some((sale) => sale.id === event.sale.id)) {
      throw new InvalidQueueTransitionError('enqueue', 'duplicate');
    }

    return [{ ...event.sale, status: 'pending', attempts: 0, nextAttemptAt: now, lastError: null }, ...sales];
  }

  if (event.type === 'record_synced') {
    if (sales.some((sale) => sale.id === event.sale.id)) {
      throw new InvalidQueueTransitionError('record_synced', 'duplicate');
    }

    return [{
      ...event.sale,
      status: 'synced',
      invoiceNumber: event.invoiceNumber,
      ...(event.invoiceId ? { invoiceId: event.invoiceId } : {}),
      syncedAt: now,
    }, ...sales];
  }

  if (event.type === 'recover') {
    return sales.map((sale) => (sale.status === 'syncing' ? { ...core(sale), status: 'pending', attempts: sale.attempts, nextAttemptAt: now, lastError: 'Interrupted, retrying' } : sale));
  }

  if (event.type === 'prune') {
    return pruneSynced(sales, event.keepSynced);
  }

  if (!sales.some((sale) => sale.id === event.id)) {
    throw new InvalidQueueTransitionError(event.type, 'missing');
  }

  return sales.flatMap((sale) => {
    if (sale.id !== event.id) {
      return [sale];
    }

    const next = transition(sale, event, now);

    return next ? [next] : [];
  });
}

export function dueSales(sales: readonly QueuedSale[], now: number): QueuedSale[] {
  return sales
    .filter((sale) => sale.status === 'pending' && sale.nextAttemptAt <= now)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function unsyncedCount(sales: readonly QueuedSale[]): number {
  return sales.filter((sale) => sale.status === 'pending' || sale.status === 'syncing').length;
}
