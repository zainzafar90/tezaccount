import type { MinorUnits } from '@tezaccount/shared';
import { localIsoDate } from './pos-checkout-payload';
import type { QueuedSale } from './pos-queue';

export interface TodaySummary {
  count: number;
  totalMinor: MinorUnits;
  waiting: number;
  rejected: number;
}

export function summarizeToday(sales: readonly QueuedSale[], now: number): TodaySummary {
  const today = localIsoDate(new Date(now));
  const summary: TodaySummary = { count: 0, totalMinor: 0n, waiting: 0, rejected: 0 };

  for (const sale of sales) {
    if (sale.status === 'rejected') {
      summary.rejected += 1;
      continue;
    }

    if (sale.status !== 'synced') {
      summary.waiting += 1;
    }

    if (localIsoDate(new Date(sale.createdAt)) === today) {
      summary.count += 1;
      summary.totalMinor += BigInt(sale.totalMinor);
    }
  }

  return summary;
}
