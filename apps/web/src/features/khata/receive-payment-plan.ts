import {
  allocateLumpSumAcrossInvoices, allocateTranche, type DivisionSlice, type TrancheAllocationResult,
} from '@tezaccount/accounting-core';
import { minorStringToBigInt, minorToDecimalString, toMinor, type MinorUnits } from '@tezaccount/shared';
import type { InvoiceView, TrancheMode } from './khata.types';
import { CASH_ACCOUNT_CODE } from '../sales/payment-method-account';
import { buildManualReceivePlan, isMoneyInput, type ManualSplitError, type ManualSplitEvaluation } from './receive-payment-manual';

export { isMoneyInput };

export type SplitMode = TrancheMode;
export type AutoSplitMode = Exclude<TrancheMode, 'manual'>;
export type ReceiptRoute = 'tranche' | 'pdc';
export type ReceiptMethod = 'cash' | 'bank' | 'cheque';

export interface ReceivePlan {
  appliedMinor: MinorUnits;
  surplusMinor: MinorUnits;
  allocations: Array<{ invoiceId: string; amountMajor: string }>;
  divisions: Array<{ name: string; minor: MinorUnits }>;
  picksExceedAmount: boolean;
  manualInvoiceId?: string;
  manualSplits?: Array<{ businessUnitId: string; amountMajor: string }>;
  manualEval?: ManualSplitEvaluation;
  manualError?: ManualSplitError;
}

interface PlannedBill {
  invoiceId: string;
  allocation: TrancheAllocationResult;
}

const sliceMinor = (raw: string | undefined, fallback: number): MinorUnits =>
  (raw ? minorStringToBigInt(raw) : toMinor(fallback.toFixed(2)));

export function toCoreSlices(invoice: InvoiceView, businessUnitId?: string): DivisionSlice[] {
  return invoice.unitSlices
    .filter((slice) => !businessUnitId || slice.businessUnitId === businessUnitId)
    .filter((slice) => (slice.remainingMinor ? minorStringToBigInt(slice.remainingMinor) > 0n : slice.remaining > 0))
    .map((slice) => ({
      businessUnitId: slice.businessUnitId,
      businessUnitName: slice.businessUnitName,
      priorityRank: slice.priorityRank,
      originalAmountMinor: sliceMinor(slice.originalMinor, slice.original),
      creditedAmountMinor: sliceMinor(slice.creditedMinor, slice.credited),
      paidAmountMinor: sliceMinor(slice.paidMinor, slice.paid),
      remainingAmountMinor: sliceMinor(slice.remainingMinor, slice.remaining),
    }))
    .sort((a, b) => a.priorityRank - b.priorityRank || a.businessUnitId.localeCompare(b.businessUnitId));
}

export function oldestFirst(invoices: InvoiceView[]): InvoiceView[] {
  return [...invoices].sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate) || a.id.localeCompare(b.id));
}

export function sumOpenMinor(invoices: InvoiceView[], businessUnitId?: string): MinorUnits {
  return invoices.reduce(
    (sum, inv) => sum + toCoreSlices(inv, businessUnitId).reduce((s, slice) => s + slice.remainingAmountMinor, 0n),
    0n
  );
}

export function openDivisionBalances(invoices: InvoiceView[]): Array<{ id: string; name: string; remainingMinor: MinorUnits }> {
  const byUnit = new Map<string, { id: string; name: string; priorityRank: number; remainingMinor: MinorUnits }>();

  for (const inv of invoices) {
    for (const slice of toCoreSlices(inv)) {
      const prev = byUnit.get(slice.businessUnitId);

      byUnit.set(slice.businessUnitId, {
        id: slice.businessUnitId,
        name: slice.businessUnitName ?? slice.businessUnitId,
        priorityRank: prev ? Math.min(prev.priorityRank, slice.priorityRank) : slice.priorityRank,
        remainingMinor: (prev?.remainingMinor ?? 0n) + slice.remainingAmountMinor,
      });
    }
  }

  return [...byUnit.values()]
    .sort((a, b) => a.priorityRank - b.priorityRank || a.name.localeCompare(b.name))
    .map(({ id, name, remainingMinor }) => ({ id, name, remainingMinor }));
}

export function invalidInvoicePicks(openInvoices: InvoiceView[], picks: Record<string, string>, businessUnitId?: string): boolean {
  const open = new Map(openInvoices.map(inv => [inv.id, sumOpenMinor([inv], businessUnitId)]));

  return Object.entries(picks).some(([id, amount]) =>
    amount.trim() !== '' && (!isMoneyInput(amount) || parseMinorOrZero(amount) > (open.get(id) ?? 0n))
  );
}

export function parseMinorOrZero(value: string): MinorUnits {
  try {
    return toMinor(value.trim() === '' ? '0' : value);
  } catch {
    return 0n;
  }
}

function planByOldest(invoices: InvoiceView[], totalMinor: MinorUnits, mode: AutoSplitMode, businessUnitId?: string): PlannedBill[] {
  const core = invoices
    .map((inv) => ({ invoiceId: inv.id, invoiceDate: inv.invoiceDate, slices: toCoreSlices(inv, businessUnitId) }))
    .filter((inv) => inv.slices.length > 0);

  return allocateLumpSumAcrossInvoices(core, totalMinor, mode).perInvoice;
}

function planByPicks(invoices: InvoiceView[], picks: Record<string, string>, mode: AutoSplitMode, businessUnitId?: string): PlannedBill[] {
  return oldestFirst(invoices).flatMap((inv) => {
    const pickMinor = parseMinorOrZero(picks[inv.id] ?? '');
    const slices = toCoreSlices(inv, businessUnitId);
    const openMinor = slices.reduce((s, slice) => s + slice.remainingAmountMinor, 0n);

    if (pickMinor <= 0n || openMinor <= 0n) {
      return [];
    }

    return [{ invoiceId: inv.id, allocation: allocateTranche(slices, pickMinor <= openMinor ? pickMinor : openMinor, mode) }];
  });
}

function collectDivisions(invoices: InvoiceView[], planned: PlannedBill[]): ReceivePlan['divisions'] {
  const names = new Map(invoices.flatMap((inv) => inv.unitSlices.map((s) => [s.businessUnitId, s.businessUnitName ?? s.businessUnitId] as const)));
  const totals = new Map<string, MinorUnits>();

  for (const bill of planned) {
    for (const item of bill.allocation.allocations) {
      totals.set(item.businessUnitId, (totals.get(item.businessUnitId) ?? 0n) + item.allocatedMinor);
    }
  }

  return [...totals.entries()]
    .filter(([, minor]) => minor > 0n)
    .map(([id, minor]) => ({ name: names.get(id) ?? id, minor }));
}

export function buildReceivePlan(
  openInvoices: InvoiceView[], totalMinor: MinorUnits, mode: SplitMode,
  picks?: Record<string, string>, manualSplits?: Record<string, string>, manualTargetId?: string | null, businessUnitId?: string
): ReceivePlan {
  if (mode === 'manual') {
    return buildManualReceivePlan({
      openInvoices, totalMinor, picks, manualSplits, manualTargetId, parseMinor: parseMinorOrZero, openSlices: toCoreSlices,
    });
  }

  const targetUnit = businessUnitId || undefined;
  const usePicks = picks !== undefined && Object.values(picks).some((v) => parseMinorOrZero(v) > 0n);
  let planned: PlannedBill[] = [];

  if (usePicks) {
    planned = planByPicks(openInvoices, picks, mode, targetUnit);
  } else if (totalMinor > 0n) {
    planned = planByOldest(openInvoices, totalMinor, mode, targetUnit);
  }

  const applied = planned.reduce((sum, bill) => sum + bill.allocation.appliedMinor, 0n);

  return {
    appliedMinor: applied,
    surplusMinor: totalMinor > applied ? totalMinor - applied : 0n,
    allocations: planned
      .filter((bill) => bill.allocation.appliedMinor > 0n)
      .map((bill) => ({ invoiceId: bill.invoiceId, amountMajor: minorToDecimalString(bill.allocation.appliedMinor) })),
    divisions: collectDivisions(openInvoices, planned),
    picksExceedAmount: usePicks && applied > totalMinor,
  };
}

export function resolveReceiptRoute(method: ReceiptMethod, chequeDate: string, today: string): ReceiptRoute {
  return method === 'cheque' && chequeDate > today ? 'pdc' : 'tranche';
}

export function selectableBankAccounts<T extends { code: string }>(accounts: T[]): T[] {
  return accounts.filter((account) => account.code !== CASH_ACCOUNT_CODE);
}

export function resolveSplitMode(orgMode: string | undefined, choice: SplitMode | undefined): SplitMode | undefined {
  if (choice) {
    return choice;
  }

  if (orgMode === undefined) {
    return undefined;
  }

  return orgMode === 'priority_waterfall' ? 'priority_waterfall' : 'pro_rata';
}

export function describeFullBalance(openBillsMinor: MinorUnits, ledgerMinor: MinorUnits) {
  if (ledgerMinor <= 0n) {
    return { amountMinor: 0n, creditMinor: 0n };
  }

  return { amountMinor: ledgerMinor, creditMinor: openBillsMinor > ledgerMinor ? openBillsMinor - ledgerMinor : 0n };
}
