import { and, asc, eq, inArray } from 'drizzle-orm';
import { allocateTranche, type DivisionSlice } from '@tezaccount/accounting-core';
import { invoiceUnitSlices, type businessUnits, type salesInvoices, type TezAccountTx } from '@tezaccount/db';
import { minorStringToBigInt, toMinor, type MinorUnits, type TrancheAllocationMode } from '@tezaccount/shared';
import { DomainError } from '../../infra/errors.js';
import { allocateAvailableTx } from '../ledger/settlement-availability.js';

type InvoiceRow = typeof salesInvoices.$inferSelect;
type SliceRow = typeof invoiceUnitSlices.$inferSelect;
type UnitRow = typeof businessUnits.$inferSelect;

export interface PlannedInvoiceAllocation {
  invoice: InvoiceRow;
  allocation: ReturnType<typeof allocateTranche>;
}

export interface TranchePlanInput {
  targetInvoices: InvoiceRow[];
  invoiceSlicesMap: Map<string, SliceRow[]>;
  unitById: Map<string, UnitRow>;
  totalSettledMinor: MinorUnits;
  allocationMode: TrancheAllocationMode;
  businessUnitId?: string;
  explicitInvoiceId?: string;
  holdAsAdvance?: boolean;
  invoiceAllocations?: Array<{ invoiceId: string; amountMajor: string | number }>;
  manualSplits?: Array<{ businessUnitId: string; amountMajor?: string | number; amountMinor?: string }>;
}

export function groupBy<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();

  for (const row of rows) {
    const list = groups.get(key(row)) ?? [];

    list.push(row);
    groups.set(key(row), list);
  }

  return groups;
}

export async function lockDocumentSlicesTx(tx: TezAccountTx, documentType: 'SI' | 'VI', documentIds: string[]) {
  const rows = documentIds.length > 0
    ? await tx.select().from(invoiceUnitSlices)
        .where(and(eq(invoiceUnitSlices.documentType, documentType), inArray(invoiceUnitSlices.documentId, documentIds)))
        .orderBy(asc(invoiceUnitSlices.id)).for('update')
    : [];

  return groupBy(rows, (row) => row.documentId);
}

export function toDomainSlices(rows: SliceRow[], unitById: Map<string, UnitRow>, txn = false): DivisionSlice[] {
  return rows.map((slice) => ({
    businessUnitId: slice.businessUnitId,
    priorityRank: unitById.get(slice.businessUnitId)?.priorityRank ?? 100,
    originalAmountMinor: txn ? slice.originalTxnMinor : slice.originalAmountMinor,
    creditedAmountMinor: txn ? slice.creditedTxnMinor : slice.creditedAmountMinor,
    paidAmountMinor: txn ? slice.paidTxnMinor : slice.paidAmountMinor,
    remainingAmountMinor: txn ? slice.remainingTxnMinor : slice.remainingAmountMinor,
  }));
}

export function resolveMoneyMinor(minorStr: string | undefined, majorVal: string | number | undefined, field: string, scale = 2): MinorUnits {
  if (minorStr !== undefined) {
    return minorStringToBigInt(minorStr);
  }

  if (majorVal !== undefined) {
    return toMinor(majorVal, scale);
  }

  throw new DomainError(`Missing ${field} amount`, 400, 'MISSING_AMOUNT');
}

function resolveSplitMinor(split: { amountMajor?: string | number; amountMinor?: string }): MinorUnits {
  if (split.amountMinor === undefined && split.amountMajor === undefined) {
    throw new DomainError('Manual split requires amountMinor or amountMajor', 400, 'INVALID_MANUAL_SPLIT');
  }

  return resolveMoneyMinor(split.amountMinor, split.amountMajor, 'manual split');
}

function slicesForInvoice(input: TranchePlanInput, invoice: InvoiceRow): DivisionSlice[] {
  const slices = toDomainSlices(input.invoiceSlicesMap.get(invoice.id) ?? [], input.unitById);

  return input.businessUnitId ? slices.filter((slice) => slice.businessUnitId === input.businessUnitId) : slices;
}

function requireTargetSlices(input: TranchePlanInput, invoice: InvoiceRow) {
  const slices = slicesForInvoice(input, invoice);
  const openMinor = input.businessUnitId
    ? slices.reduce((sum, slice) => sum + slice.remainingAmountMinor, 0n)
    : invoice.balanceDueMinor;

  if (input.businessUnitId && openMinor <= 0n) {
    throw new DomainError(`No open balance for the selected division on ${invoice.invoiceNumber}`, 400, 'NO_OPEN_UNIT_SLICE');
  }

  return { slices, openMinor };
}

function planRequestedInvoices(input: TranchePlanInput, requests: NonNullable<TranchePlanInput['invoiceAllocations']>) {
  if (input.allocationMode === 'manual') {
    throw new DomainError('Manual division splits cannot be combined with multi-invoice allocations', 400, 'INVALID_ALLOCATION_MODE');
  }

  const invById = new Map(input.targetInvoices.map((inv) => [inv.id, inv]));
  const seen = new Set<string>();
  const plans: PlannedInvoiceAllocation[] = [];
  let requestedTotal = 0n;

  for (const req of requests) {
    if (seen.has(req.invoiceId)) {
      throw new DomainError('Duplicate invoice in allocation list', 400, 'DUPLICATE_INVOICE_ALLOCATION');
    }

    seen.add(req.invoiceId);
    const invoice = invById.get(req.invoiceId);

    if (!invoice) {
      throw new DomainError(`Open invoice not found: ${req.invoiceId}`, 404, 'INVOICE_NOT_FOUND');
    }

    const { slices, openMinor } = requireTargetSlices(input, invoice);
    const amtMinor = toMinor(req.amountMajor);

    if (amtMinor > openMinor) {
      throw new DomainError(`Allocation exceeds open balance on ${invoice.invoiceNumber}`, 400, 'ALLOCATION_EXCEEDS_BALANCE');
    }

    requestedTotal += amtMinor;

    if (requestedTotal > input.totalSettledMinor) {
      throw new DomainError('Total invoice allocations exceed receipt amount', 400, 'ALLOCATION_EXCEEDS_RECEIPT');
    }

    plans.push({ invoice, allocation: allocateTranche(slices, amtMinor, input.allocationMode) });
  }

  const totalApplied = plans.reduce((sum, p) => sum + p.allocation.appliedMinor, 0n);

  return { plans, unallocatedMinor: input.totalSettledMinor - totalApplied };
}

export async function buildTranchePlan(
  tx: TezAccountTx, date: string, input: TranchePlanInput
): Promise<{ plans: PlannedInvoiceAllocation[]; unallocatedMinor: MinorUnits }> {
  if (input.businessUnitId && input.allocationMode === 'manual') {
    throw new DomainError('Manual division splits cannot be combined with a single division filter', 400, 'INVALID_ALLOCATION_MODE');
  }

  if (input.invoiceAllocations && input.invoiceAllocations.length > 0) {
    return planRequestedInvoices(input, input.invoiceAllocations);
  }

  if (input.holdAsAdvance && !input.explicitInvoiceId) {
    if (input.businessUnitId) {
      throw new DomainError('Advance receipts without open invoices cannot target a single division', 400, 'ADVANCE_CANNOT_TARGET_UNIT');
    }

    return { plans: [], unallocatedMinor: input.totalSettledMinor };
  }

  if (input.explicitInvoiceId) {
    const invoice = input.targetInvoices[0];

    if (!invoice) {
      throw new DomainError(`Target invoice not found: ${input.explicitInvoiceId}`, 404, 'INVOICE_NOT_FOUND');
    }

    const { slices } = requireTargetSlices(input, invoice);
    const manual = input.manualSplits?.map((split) => ({ businessUnitId: split.businessUnitId, amountMinor: resolveSplitMinor(split) }));
    const allocation = allocateTranche(slices, input.totalSettledMinor, input.allocationMode, manual);

    return { plans: [{ invoice, allocation }], unallocatedMinor: allocation.unallocatedSurplusMinor };
  }

  if (input.allocationMode === 'manual') {
    throw new DomainError('Manual allocation requires selecting a specific invoice', 400, 'MANUAL_REQUIRES_INVOICE');
  }

  const openDocs = input.targetInvoices
    .map((invoice) => ({ invoiceId: invoice.id, invoiceDate: invoice.invoiceDate, slices: slicesForInvoice(input, invoice) }))
    .filter((doc) => !input.businessUnitId || doc.slices.some((slice) => slice.remainingAmountMinor > 0n));
  const multi = await allocateAvailableTx(tx, 'SI', date, openDocs, input.totalSettledMinor, input.allocationMode);
  const invById = new Map(input.targetInvoices.map((inv) => [inv.id, inv]));
  const plans = multi.perInvoice.flatMap((item) => {
    const invoice = invById.get(item.invoiceId);

    return invoice ? [{ invoice, allocation: item.allocation }] : [];
  });

  if (input.businessUnitId && plans.length === 0) {
    throw new DomainError('No open invoices found for the selected division', 400, 'NO_OPEN_UNIT_BALANCE');
  }

  return { plans, unallocatedMinor: multi.unallocatedCustomerAdvanceMinor };
}
