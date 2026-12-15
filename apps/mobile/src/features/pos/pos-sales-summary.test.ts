import { describe, expect, it } from 'vitest';
import type { QueuedSale } from './pos-queue';
import { summarizeToday } from './pos-sales-summary';

const NOW = new Date(2026, 11, 15, 18, 0).getTime();
const YESTERDAY = new Date(2026, 11, 14, 23, 0).getTime();

function sale(status: QueuedSale['status'], createdAt: number, totalMinor: string): QueuedSale {
  const core = { id: `${status}-${createdAt}`, createdAt, payload: {} as QueuedSale['payload'], lines: [], totalMinor, tenderedMinor: totalMinor };

  if (status === 'synced') {
    return { ...core, status, invoiceNumber: 'INV-1', syncedAt: createdAt };
  }

  if (status === 'rejected') {
    return { ...core, status, reason: 'Stock', rejectedAt: createdAt };
  }

  if (status === 'syncing') {
    return { ...core, status, attempts: 1 };
  }

  return { ...core, status, attempts: 0, nextAttemptAt: createdAt, lastError: null };
}

describe('summarizeToday', () => {
  it('totals today on this phone, counts every unsynced sale and leaves rejected out', () => {
    const summary = summarizeToday([
      sale('synced', NOW - 1_000, '45000'),
      sale('pending', NOW - 2_000, '365000'),
      sale('pending', YESTERDAY, '10000'),
      sale('rejected', NOW - 3_000, '99999'),
    ], NOW);

    expect(summary).toEqual({ count: 2, totalMinor: 410_000n, waiting: 2, rejected: 1 });
  });
});
