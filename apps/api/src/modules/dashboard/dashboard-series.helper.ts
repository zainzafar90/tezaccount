import type { JournalEntryRecord } from '@tezaccount/accounting-core';
import { minorToNumber } from '@tezaccount/shared';
import { buildRecentMonthKeys, monthShortLabel } from './dashboard-pnl-series.helper.js';

export type DashboardPeriod = 'week' | 'last_week' | 'month' | 'last_month' | 'q1' | 'q2' | 'q3' | 'q4' | 'fy' | 'all';

export function computeDashboardPeriodRange(
  todayIso: string,
  period: DashboardPeriod
): { fromDate?: string; toDate?: string } {
  if (period === 'all') {
    return {};
  }

  const year = Number(todayIso.slice(0, 4));
  const month = Number(todayIso.slice(5, 7));
  const fyStartYear = month >= 7 ? year : year - 1;

  if (period === 'week' || period === 'last_week') {
    const endDt = new Date(`${todayIso}T00:00:00Z`);

    if (period === 'last_week') {
      endDt.setUTCDate(endDt.getUTCDate() - 7);
    }

    const startDt = new Date(endDt.getTime());

    startDt.setUTCDate(startDt.getUTCDate() - 6);

    return { fromDate: startDt.toISOString().slice(0, 10), toDate: endDt.toISOString().slice(0, 10) };
  }

  if (period === 'month') {
    return { fromDate: `${todayIso.slice(0, 7)}-01`, toDate: todayIso };
  }

  if (period === 'last_month') {
    const startDt = new Date(Date.UTC(year, month - 2, 1));
    const endDt = new Date(Date.UTC(year, month - 1, 0));

    return { fromDate: startDt.toISOString().slice(0, 10), toDate: endDt.toISOString().slice(0, 10) };
  }

  const quarters: Record<string, { fromDate: string; toDate: string }> = {
    q1: { fromDate: `${fyStartYear}-07-01`, toDate: `${fyStartYear}-09-30` },
    q2: { fromDate: `${fyStartYear}-10-01`, toDate: `${fyStartYear}-12-31` },
    q3: { fromDate: `${fyStartYear + 1}-01-01`, toDate: `${fyStartYear + 1}-03-31` },
    q4: { fromDate: `${fyStartYear + 1}-04-01`, toDate: `${fyStartYear + 1}-06-30` },
  };

  return quarters[period] ?? { fromDate: `${fyStartYear}-07-01`, toDate: `${fyStartYear + 1}-06-30` };
}

export function buildMonthlyCashFlowSeries(params: {
  todayIso: string;
  monthsCount: number;
  entries: JournalEntryRecord[];
  bankAccountCodes: Set<string>;
  excludedEntryIds?: Set<string>;
}) {
  const keys = buildRecentMonthKeys(params.todayIso, params.monthsCount);

  const map = new Map<string, { cashIn: bigint; cashOut: bigint }>(keys.map((k) => [k, { cashIn: 0n, cashOut: 0n }]));

  for (const entry of params.entries) {
    if (entry.status !== 'posted' || params.excludedEntryIds?.has(entry.id)) {
      continue;
    }

    const ym = entry.entryDate.slice(0, 7);
    const bucket = map.get(ym);

    if (!bucket) {
      continue;
    }

    let netBankDelta = 0n;

    for (const line of entry.lines) {
      if (!params.bankAccountCodes.has(line.accountCode)) {
        continue;
      }

      netBankDelta += line.debitBaseMinor - line.creditBaseMinor;
    }

    if (netBankDelta > 0n) {
      bucket.cashIn += netBankDelta;
    } else if (netBankDelta < 0n) {
      bucket.cashOut += -netBankDelta;
    }
  }

  return keys.map((ym) => {
    const b = map.get(ym) ?? { cashIn: 0n, cashOut: 0n };

    return { month: ym, label: monthShortLabel(ym), cashIn: minorToNumber(b.cashIn), cashOut: minorToNumber(b.cashOut), net: minorToNumber(b.cashIn - b.cashOut) };
  });
}
