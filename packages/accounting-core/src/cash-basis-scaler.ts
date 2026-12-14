import type { MinorUnits } from '@tezaccount/shared';
import type { JournalLineInput } from './journal.js';

export interface UnitCashSettlementRatio {
  settledMinor: MinorUnits;
  totalMinor: MinorUnits;
}

export interface CashBasisSettlementLink {
  journalEntryId: string;
  settledMinor: MinorUnits;
  totalMinor: MinorUnits;
  byBusinessUnit?: Record<string, UnitCashSettlementRatio>;
  opening?: Omit<CashBasisSettlementLink, 'opening'>;
}

const INVENTORY_COGS_CODES = new Set(['510205', '230101', '230102']);

export function addAccountTotals(
  totals: Map<string, { dr: MinorUnits; cr: MinorUnits }>,
  code: string,
  dr: MinorUnits,
  cr: MinorUnits
): void {
  if (dr === 0n && cr === 0n) {
    return;
  }

  const current = totals.get(code) ?? { dr: 0n, cr: 0n };

  current.dr += dr;
  current.cr += cr;
  totals.set(code, current);
}

function scaleSideBalanced(amounts: MinorUnits[], targetSum: MinorUnits, sideTotal: MinorUnits): MinorUnits[] {
  if (sideTotal <= 0n || targetSum <= 0n) {
    return amounts.map(() => 0n);
  }

  const rows = amounts.map((amount, index) => {
    const num = amount * targetSum;

    return { index, share: num / sideTotal, rem: num % sideTotal };
  });
  let left = targetSum - rows.reduce((acc, row) => acc + row.share, 0n);

  rows.sort((a, b) => {
    if (b.rem !== a.rem) {
      return b.rem > a.rem ? 1 : -1;
    }

    return a.index - b.index;
  });

  for (const row of rows) {
    if (left <= 0n) {
      break;
    }

    row.share += 1n;
    left -= 1n;
  }

  const out: MinorUnits[] = new Array<MinorUnits>(amounts.length).fill(0n);

  for (const row of rows) {
    out[row.index] = row.share;
  }

  return out;
}

type SettledLine<T> = (line: T, debit: MinorUnits, credit: MinorUnits) => void;

function sideTotals(lines: JournalLineInput[]): [dr: MinorUnits, cr: MinorUnits] {
  return [lines.reduce((acc, line) => acc + line.debitBaseMinor, 0n), lines.reduce((acc, line) => acc + line.creditBaseMinor, 0n)];
}

function scaleBalancedSubset<T extends JournalLineInput>(
  subset: T[],
  settledMinor: MinorUnits,
  totalMinor: MinorUnits,
  emit: SettledLine<T>
): void {
  if (subset.length === 0 || totalMinor <= 0n || settledMinor <= 0n) {
    return;
  }

  const [entryDr, entryCr] = sideTotals(subset);

  if (entryDr <= 0n && entryCr <= 0n) {
    return;
  }

  const capped = settledMinor > totalMinor ? totalMinor : settledMinor;
  const targetDr = (entryDr * capped + totalMinor / 2n) / totalMinor;
  const targetCr = (entryCr * capped + totalMinor / 2n) / totalMinor;
  const scaledDr = scaleSideBalanced(subset.map((line) => line.debitBaseMinor), targetDr, entryDr);
  const scaledCr = scaleSideBalanced(subset.map((line) => line.creditBaseMinor), targetCr, entryCr);

  subset.forEach((line, index) => {
    emit(line, scaledDr[index] ?? 0n, scaledCr[index] ?? 0n);
  });
}

function isBalanced(subset: JournalLineInput[]): boolean {
  const [dr, cr] = sideTotals(subset);

  return dr === cr;
}

function scaleSettlement<T extends JournalLineInput>(
  lines: T[],
  settlement: CashBasisSettlementLink,
  emit: SettledLine<T>,
  businessUnitId?: string,
  projectId?: string
): void {
  const scoped = lines.filter((line) => (!businessUnitId || line.businessUnitId === businessUnitId) && (!projectId || line.projectId === projectId));

  if (scoped.length === 0) {
    return;
  }

  const byUnit = new Map<string, T[]>();

  for (const line of scoped) {
    const key = line.businessUnitId ?? '__shared__';
    const list = byUnit.get(key) ?? [];

    list.push(line);
    byUnit.set(key, list);
  }

  if (byUnit.size > 1 && isBalanced(scoped) && [...byUnit.values()].some((subset) => !isBalanced(subset))) {
    scaleBalancedSubset(scoped, settlement.settledMinor, settlement.totalMinor, emit);

    return;
  }

  for (const [unitKey, unitLines] of byUnit.entries()) {
    const ratio =
      settlement.byBusinessUnit && unitKey in settlement.byBusinessUnit
        ? settlement.byBusinessUnit[unitKey]
        : { settledMinor: settlement.settledMinor, totalMinor: settlement.totalMinor };

    if (!ratio || ratio.totalMinor <= 0n || ratio.settledMinor <= 0n) {
      continue;
    }

    /* Scale blocks independently to prevent cross-block penny drift */
    const revenueLines = unitLines.filter((line) => !INVENTORY_COGS_CODES.has(line.accountCode));
    const cogsLines = unitLines.filter((line) => INVENTORY_COGS_CODES.has(line.accountCode));

    if (isBalanced(revenueLines) && isBalanced(cogsLines)) {
      scaleBalancedSubset(revenueLines, ratio.settledMinor, ratio.totalMinor, emit);
      scaleBalancedSubset(cogsLines, ratio.settledMinor, ratio.totalMinor, emit);
    } else {
      scaleBalancedSubset(unitLines, ratio.settledMinor, ratio.totalMinor, emit);
    }
  }
}

export function forEachSettledCashLine<T extends JournalLineInput>(
  lines: T[], settlement: CashBasisSettlementLink, emit: SettledLine<T>, businessUnitId?: string, projectId?: string
): void {
  if (!settlement.opening) {
    scaleSettlement(lines, settlement, emit, businessUnitId, projectId);

    return;
  }

  const movement = new Map<T, bigint>();
  const accumulate = (sign: bigint): SettledLine<T> => (line, debit, credit) => {
    movement.set(line, (movement.get(line) ?? 0n) + sign * (debit - credit));
  };

  scaleSettlement(lines, settlement.opening, accumulate(-1n), businessUnitId, projectId);
  scaleSettlement(lines, settlement, accumulate(1n), businessUnitId, projectId);

  for (const [line, net] of movement) {
    if (net !== 0n) {
      emit(line, net > 0n ? net : 0n, net < 0n ? -net : 0n);
    }
  }
}

export function applySettledCashLines(
  lines: JournalLineInput[], settlement: CashBasisSettlementLink, totals: Map<string, { dr: MinorUnits; cr: MinorUnits }>, businessUnitId?: string, projectId?: string
) {
  forEachSettledCashLine(lines, settlement, (line, dr, cr) => {
    addAccountTotals(totals, line.accountCode, dr, cr);
  }, businessUnitId, projectId);
}
