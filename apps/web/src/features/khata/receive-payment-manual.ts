import { allocateTranche, type DivisionSlice } from '@tezaccount/accounting-core';
import { minorToDecimalString, toMinor, type MinorUnits } from '@tezaccount/shared';
import type { BusinessUnitSummary, InvoiceView } from './khata.types';

export type ManualSplitError = 'requires_single_bill' | 'invalid_input' | 'sum_mismatch';

export type DivisionNoticeState =
  | { kind: 'none' }
  | { kind: 'single_org_unit'; divisionName: string }
  | { kind: 'single_bill_unit'; divisionName: string }
  | { kind: 'multi_unit' };

export interface ManualSplitEvaluation {
  targetMinor: MinorUnits;
  assignedMinor: MinorUnits;
  remainingToAssignMinor: MinorUnits;
  surplusMinor: MinorUnits;
  invalidUnitIds: string[];
  error?: ManualSplitError;
  payload: Array<{ businessUnitId: string; amountMajor: string }>;
  divisions: Array<{ name: string; minor: MinorUnits }>;
}

export function isMoneyInput(value: string): boolean {
  return /^\d{1,12}(\.\d{1,2})?$/.test(value.trim());
}

function parseSplitMinor(raw: string): { valid: boolean; minor: MinorUnits } {
  const trimmed = raw.trim();

  if (trimmed === '') {
    return { valid: true, minor: 0n };
  }

  return isMoneyInput(trimmed) ? { valid: true, minor: toMinor(trimmed) } : { valid: false, minor: 0n };
}

export function seedManualSplits(
  slices: DivisionSlice[],
  totalMinor: MinorUnits,
  fallbackMode: 'pro_rata' | 'priority_waterfall'
): Record<string, string> {
  const result: Record<string, string> = Object.fromEntries(slices.map((s) => [s.businessUnitId, '0.00']));

  if (slices.length === 0 || totalMinor <= 0n) {
    return result;
  }

  for (const item of allocateTranche(slices, totalMinor, fallbackMode).allocations) {
    result[item.businessUnitId] = minorToDecimalString(item.allocatedMinor);
  }

  return result;
}

export function evaluateManualSplits(
  slices: DivisionSlice[],
  totalMinor: MinorUnits,
  manualSplits: Record<string, string>
): ManualSplitEvaluation {
  const openMinor = slices.reduce((sum, slice) => sum + slice.remainingAmountMinor, 0n);
  const targetMinor = totalMinor <= openMinor ? totalMinor : openMinor;
  const surplusMinor = totalMinor > openMinor ? totalMinor - openMinor : 0n;
  const invalidUnitIds: string[] = [];
  const entries: Array<{ slice: DivisionSlice; minor: MinorUnits }> = [];
  let assignedMinor = 0n;

  for (const slice of slices) {
    const parsed = parseSplitMinor(manualSplits[slice.businessUnitId] ?? '');

    if (!parsed.valid || parsed.minor > slice.remainingAmountMinor) {
      invalidUnitIds.push(slice.businessUnitId);
    }

    assignedMinor += parsed.minor;
    entries.push({ slice, minor: parsed.minor });
  }

  let error: ManualSplitError | undefined;

  if (invalidUnitIds.length > 0) {
    error = 'invalid_input';
  } else if (targetMinor > 0n && assignedMinor !== targetMinor) {
    error = 'sum_mismatch';
  }

  return {
    targetMinor,
    assignedMinor,
    remainingToAssignMinor: targetMinor - assignedMinor,
    surplusMinor,
    invalidUnitIds,
    error,
    payload: entries.map(({ slice, minor }) => ({ businessUnitId: slice.businessUnitId, amountMajor: minorToDecimalString(minor) })),
    divisions: entries.filter(({ minor }) => minor > 0n).map(({ slice, minor }) => ({ name: slice.businessUnitName ?? slice.businessUnitId, minor })),
  };
}

export function resolveManualInvoice(
  openInvoices: InvoiceView[],
  picks: Record<string, string> | undefined,
  parseMinor: (raw: string) => MinorUnits,
  manualTargetId?: string | null
): InvoiceView | undefined {
  const pickedIds = Object.entries(picks ?? {}).filter(([, amount]) => parseMinor(amount) > 0n).map(([id]) => id);

  if (pickedIds.length > 1) {
    return undefined;
  }

  if (pickedIds.length === 1) {
    return openInvoices.find((inv) => inv.id === pickedIds[0]);
  }

  if (manualTargetId) {
    const targeted = openInvoices.find((inv) => inv.id === manualTargetId);

    if (targeted) {
      return targeted;
    }
  }

  return openInvoices.length === 1 ? openInvoices[0] : undefined;
}

export function pickDefaultManualInvoice(
  openInvoices: InvoiceView[],
  openSlices: (invoice: InvoiceView) => DivisionSlice[]
): InvoiceView | undefined {
  return openInvoices.find((inv) => openSlices(inv).length > 1) ?? openInvoices[0];
}

export function buildManualReceivePlan(params: {
  openInvoices: InvoiceView[];
  totalMinor: MinorUnits;
  picks?: Record<string, string>;
  manualSplits?: Record<string, string>;
  manualTargetId?: string | null;
  parseMinor: (raw: string) => MinorUnits;
  openSlices: (invoice: InvoiceView) => DivisionSlice[];
}) {
  const target = resolveManualInvoice(params.openInvoices, params.picks, params.parseMinor, params.manualTargetId);

  if (!target) {
    return {
      appliedMinor: 0n, surplusMinor: 0n, allocations: [] as Array<{ invoiceId: string; amountMajor: string }>,
      divisions: [] as Array<{ name: string; minor: MinorUnits }>, picksExceedAmount: false,
      manualError: 'requires_single_bill' as ManualSplitError,
    };
  }

  const manualEval = evaluateManualSplits(params.openSlices(target), params.totalMinor, params.manualSplits ?? {});

  return {
    appliedMinor: manualEval.targetMinor,
    surplusMinor: manualEval.surplusMinor,
    allocations: manualEval.targetMinor > 0n ? [{ invoiceId: target.id, amountMajor: minorToDecimalString(manualEval.targetMinor) }] : [],
    divisions: manualEval.divisions,
    picksExceedAmount: false,
    manualInvoiceId: target.id,
    manualSplits: manualEval.payload,
    manualEval,
    manualError: manualEval.error,
  };
}

export function describeDivisionStatus(params: {
  hasCustomer: boolean;
  orgUnits: BusinessUnitSummary[];
  openInvoices: InvoiceView[];
  openSlices: (invoice: InvoiceView) => DivisionSlice[];
}): DivisionNoticeState {
  if (!params.hasCustomer) {
    return { kind: 'none' };
  }

  const billUnits = new Map<string, string>();

  for (const invoice of params.openInvoices) {
    for (const slice of params.openSlices(invoice)) {
      billUnits.set(slice.businessUnitId, slice.businessUnitName ?? slice.businessUnitId);
    }
  }

  if (billUnits.size > 1) {
    return { kind: 'multi_unit' };
  }

  if (params.orgUnits.length <= 1) {
    const soleName = [...billUnits.values()][0] ?? params.orgUnits[0]?.name;

    return soleName ? { kind: 'single_org_unit', divisionName: soleName } : { kind: 'none' };
  }

  const billDivision = [...billUnits.values()][0];

  return billDivision ? { kind: 'single_bill_unit', divisionName: billDivision } : { kind: 'none' };
}
