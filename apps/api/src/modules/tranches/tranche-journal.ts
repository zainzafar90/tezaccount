import type { JournalLineInput } from '@tezaccount/accounting-core';
import type { businessUnits } from '@tezaccount/db';
import type { MinorUnits } from '@tezaccount/shared';
import { NOMINAL_CODES } from '../ledger/nominal-codes.js';
import type { PlannedInvoiceAllocation } from './tranche-plan.js';

type UnitRow = typeof businessUnits.$inferSelect;

export interface BuildTrancheJournalParams {
  voucherNo: string;
  paymentDate: string;
  customerId: string;
  bankCode: string;
  paymentMode?: string;
  cashMinor: MinorUnits;
  whtMinor: MinorUnits;
  unallocatedMinor: MinorUnits;
  plans: PlannedInvoiceAllocation[];
  unitById: Map<string, UnitRow>;
  accountCodeById: Map<string, string>;
}

export function allocateWhtShares(amounts: MinorUnits[], totalWht: MinorUnits): MinorUnits[] {
  const totalAmt = amounts.reduce((sum, item) => sum + item, 0n);

  if (totalWht <= 0n || totalAmt <= 0n) {
    return amounts.map(() => 0n);
  }

  const cappedWht = totalWht <= totalAmt ? totalWht : totalAmt;
  const rows = amounts.map((amt, index) => {
    const num = amt * cappedWht;

    return { index, share: num / totalAmt, rem: num % totalAmt, cap: amt };
  });
  let left = cappedWht - rows.reduce((sum, row) => sum + row.share, 0n);

  rows.sort((a, b) => (b.rem === a.rem ? a.index - b.index : Number(b.rem > a.rem) * 2 - 1));

  for (const row of rows) {
    if (left <= 0n) {
      break;
    }

    if (row.share < row.cap) {
      row.share += 1n;
      left -= 1n;
    }
  }

  const out: MinorUnits[] = new Array<MinorUnits>(amounts.length).fill(0n);

  for (const row of rows) {
    out[row.index] = row.share;
  }

  return out;
}

export function allocateSettlementWht(amounts: bigint[], totalWht: bigint, advance: bigint) {
  if (advance <= 0n || totalWht <= 0n) {
    return allocateWhtShares(amounts, totalWht);
  }

  const applied = amounts.reduce((sum, amount) => sum + amount, 0n);
  const [allocatedWht] = allocateWhtShares([applied, advance], totalWht);

  return allocateWhtShares(amounts, allocatedWht ?? 0n);
}

export function buildTrancheJournalLines(params: BuildTrancheJournalParams): JournalLineInput[] {
  const settledIso = `${params.paymentDate}T00:00:00.000Z`;
  const line = (accountCode: string, description: string, debitBaseMinor: MinorUnits, creditBaseMinor: MinorUnits, businessUnitId?: string): JournalLineInput => ({
    accountCode, description, debitBaseMinor, creditBaseMinor,
    ...(businessUnitId ? { businessUnitId } : {}),
    partyType: 'customer', partyId: params.customerId, cashSettledAt: settledIso,
  });
  const flatAllocs = params.plans.flatMap((plan) =>
    plan.allocation.allocations
      .filter((alloc) => alloc.allocatedMinor > 0n)
      .map((alloc) => ({ invoiceNumber: plan.invoice.invoiceNumber, alloc }))
  );
  const whtShares = allocateSettlementWht(flatAllocs.map((item) => item.alloc.allocatedMinor), params.whtMinor, params.unallocatedMinor);
  const unallocatedWht = params.whtMinor - whtShares.reduce((sum, share) => sum + share, 0n);
  const unallocatedCash = params.unallocatedMinor - unallocatedWht;
  const allowDirectUnitCash = (params.paymentMode ?? 'cash') === 'cash';
  const lines: JournalLineInput[] = [];
  let sharedTillCashMinor = 0n;

  flatAllocs.forEach(({ alloc, invoiceNumber }, index) => {
    const unitId = alloc.businessUnitId;
    const unitWht = whtShares[index] ?? 0n;
    const unitCash = alloc.allocatedMinor - unitWht;
    const cashAccountId = allowDirectUnitCash ? params.unitById.get(unitId)?.defaultCashAccountId : undefined;
    const directCashCode = cashAccountId ? params.accountCodeById.get(cashAccountId) : undefined;

    if (unitCash > 0n && directCashCode) {
      lines.push(line(directCashCode, `${params.voucherNo} direct unit receipt`, unitCash, 0n, unitId));
    } else if (unitCash > 0n) {
      sharedTillCashMinor += unitCash;
      lines.push(line(NOMINAL_CODES.INTER_UNIT_CLEARING, `${params.voucherNo} till due to unit`, unitCash, 0n, unitId));
    }

    if (unitWht > 0n) {
      lines.push(line(NOMINAL_CODES.CUSTOMER_WHT, `${params.voucherNo} customer WHT`, unitWht, 0n, unitId));
    }

    lines.push(line(NOMINAL_CODES.DEBTORS, `${params.voucherNo} ${invoiceNumber}`, 0n, alloc.allocatedMinor, unitId));
  });

  const sharedBankDebit = sharedTillCashMinor + (unallocatedCash > 0n ? unallocatedCash : 0n);

  if (sharedBankDebit > 0n) {
    lines.unshift(line(params.bankCode, `Customer Receipt ${params.voucherNo}`, sharedBankDebit, 0n));
  }

  if (unallocatedWht > 0n) {
    lines.push(line(NOMINAL_CODES.CUSTOMER_WHT, `Customer WHT advance ${params.voucherNo}`, unallocatedWht, 0n));
  }

  if (sharedTillCashMinor > 0n) {
    lines.push(line(NOMINAL_CODES.INTER_UNIT_CLEARING, `${params.voucherNo} shared till liability`, 0n, sharedTillCashMinor));
  }

  if (params.unallocatedMinor > 0n) {
    lines.push(line(NOMINAL_CODES.DEBTORS, `On-account customer credit ${params.voucherNo}`, 0n, params.unallocatedMinor));
  }

  return lines;
}
