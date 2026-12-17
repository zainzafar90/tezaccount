import { and, asc, eq, inArray } from 'drizzle-orm';
import {
  accounts, businessUnits, receiptUnitAllocations, supplierBills, supplierPayments, type TezAccountTx,
} from '@tezaccount/db';
import { CURRENCY_BY_CODE, minorToNumber, type SupplierPaymentAllocationDto, type SupplierPaymentStatementDetailDto } from '@tezaccount/shared';

function currencyDigits(code: string): number {
  return CURRENCY_BY_CODE.get(code.toUpperCase())?.minorDigits ?? 2;
}

export async function loadSupplierStatementPaymentsTx(
  tx: TezAccountTx,
  organizationId: string,
  journalIds: string[],
  supplierId?: string
): Promise<Map<string, SupplierPaymentStatementDetailDto>> {
  const byJournal = new Map<string, SupplierPaymentStatementDetailDto>();

  if (journalIds.length === 0) {
    return byJournal;
  }

  const paymentRows = await tx
    .select({
      id: supplierPayments.id,
      journalEntryId: supplierPayments.journalEntryId,
      paymentMode: supplierPayments.paymentMode,
      currencyCode: supplierPayments.currencyCode,
      exchangeRate: supplierPayments.exchangeRate,
      cashAmountTxnMinor: supplierPayments.cashAmountTxnMinor,
      cashAmountMinor: supplierPayments.cashAmountMinor,
      whtAmountMinor: supplierPayments.whtAmountMinor,
      totalSettledMinor: supplierPayments.totalSettledMinor,
      unallocatedMinor: supplierPayments.unallocatedMinor,
      realizedFxGainLossMinor: supplierPayments.realizedFxGainLossMinor,
      bankCode: accounts.code,
      bankName: accounts.name,
    })
    .from(supplierPayments)
    .leftJoin(accounts, and(eq(accounts.organizationId, organizationId), eq(accounts.id, supplierPayments.bankAccountId)))
    .where(and(
      eq(supplierPayments.organizationId, organizationId),
      supplierId ? eq(supplierPayments.supplierId, supplierId) : undefined,
      inArray(supplierPayments.journalEntryId, journalIds)
    ));

  if (paymentRows.length === 0) {
    return byJournal;
  }

  const paymentIds = paymentRows.map((row) => row.id);
  const allocRows = await tx
    .select({
      settlementId: receiptUnitAllocations.settlementId,
      allocationMode: receiptUnitAllocations.allocationMode,
      allocatedMinor: receiptUnitAllocations.allocatedAmountMinor,
      billNumber: supplierBills.billNumber,
      unitName: businessUnits.name,
    })
    .from(receiptUnitAllocations)
    .innerJoin(supplierBills, and(
      eq(supplierBills.organizationId, organizationId), eq(supplierBills.id, receiptUnitAllocations.documentId)
    ))
    .innerJoin(businessUnits, and(
      eq(businessUnits.organizationId, organizationId), eq(businessUnits.id, receiptUnitAllocations.businessUnitId)
    ))
    .where(and(
      eq(receiptUnitAllocations.organizationId, organizationId),
      eq(receiptUnitAllocations.settlementType, 'VP'),
      inArray(receiptUnitAllocations.settlementId, paymentIds)
    ))
    .orderBy(asc(supplierBills.billDate), asc(supplierBills.billNumber), asc(businessUnits.priorityRank));

  const allocsByPayment = new Map<string, SupplierPaymentAllocationDto[]>();
  const modeByPayment = new Map<string, string>();

  for (const row of allocRows) {
    if (!modeByPayment.has(row.settlementId)) {
      modeByPayment.set(row.settlementId, row.allocationMode);
    }

    const list = allocsByPayment.get(row.settlementId) ?? [];

    list.push({
      billNumber: row.billNumber,
      unitName: row.unitName,
      allocated: minorToNumber(row.allocatedMinor),
      allocatedMinor: row.allocatedMinor.toString(),
    });
    allocsByPayment.set(row.settlementId, list);
  }

  for (const pay of paymentRows) {
    if (!pay.journalEntryId) {
      continue;
    }

    const digits = currencyDigits(pay.currencyCode);

    byJournal.set(pay.journalEntryId, {
      paymentMode: pay.paymentMode,
      bankCode: pay.bankCode ?? '',
      bankName: pay.bankName ?? 'Bank',
      allocationMode: modeByPayment.get(pay.id) ?? 'pro_rata',
      currencyCode: pay.currencyCode,
      exchangeRate: Number(pay.exchangeRate),
      cashAmount: minorToNumber(pay.cashAmountMinor),
      cashAmountTxn: minorToNumber(pay.cashAmountTxnMinor || pay.cashAmountMinor, digits),
      whtAmount: minorToNumber(pay.whtAmountMinor),
      whtAmountMinor: pay.whtAmountMinor.toString(),
      totalSettled: minorToNumber(pay.totalSettledMinor),
      unallocated: minorToNumber(pay.unallocatedMinor),
      unallocatedMinor: pay.unallocatedMinor.toString(),
      realizedFxGainLoss: minorToNumber(pay.realizedFxGainLossMinor),
      allocations: allocsByPayment.get(pay.id) ?? [],
    });
  }

  return byJournal;
}
