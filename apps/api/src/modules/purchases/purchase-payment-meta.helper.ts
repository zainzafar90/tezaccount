import { and, asc, eq, inArray } from 'drizzle-orm';
import {
  accounts, businessUnits, receiptUnitAllocations, supplierBills, type TezAccountTx,
} from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';

export interface PurchasePaymentAllocationView {
  billNumber: string;
  unitName: string;
  allocated: number;
}

export interface PurchasePaymentsMeta {
  bankById: Map<string, string>;
  billsByPayment: Map<string, string[]>;
  divisionsByPayment: Map<string, string[]>;
  modeByPayment: Map<string, string>;
  allocationsByPayment: Map<string, PurchasePaymentAllocationView[]>;
}

export async function loadPurchasePaymentsMetaTx(
  tx: TezAccountTx,
  organizationId: string,
  payRows: Array<{ id: string; bankAccountId: string }>,
  hideCost: boolean
): Promise<PurchasePaymentsMeta> {
  const bankById = new Map<string, string>();
  const billsByPayment = new Map<string, string[]>();
  const divisionsByPayment = new Map<string, string[]>();
  const modeByPayment = new Map<string, string>();
  const allocationsByPayment = new Map<string, PurchasePaymentAllocationView[]>();

  if (payRows.length === 0) {
    return { bankById, billsByPayment, divisionsByPayment, modeByPayment, allocationsByPayment };
  }

  const payIds = payRows.map((row) => row.id);
  const bankIds = [...new Set(payRows.map((row) => row.bankAccountId))];
  const [bankRows, allocRows] = await Promise.all([
    bankIds.length > 0
      ? tx.select({ id: accounts.id, code: accounts.code, name: accounts.name })
          .from(accounts)
          .where(and(eq(accounts.organizationId, organizationId), inArray(accounts.id, bankIds)))
      : Promise.resolve([]),
    tx.select({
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
        inArray(receiptUnitAllocations.settlementId, payIds)
      ))
      .orderBy(asc(supplierBills.billDate), asc(supplierBills.billNumber), asc(businessUnits.priorityRank)),
  ]);

  for (const bank of bankRows) {
    bankById.set(bank.id, `${bank.code} · ${bank.name}`);
  }

  for (const alloc of allocRows) {
    const bills = billsByPayment.get(alloc.settlementId) ?? [];

    if (!bills.includes(alloc.billNumber)) {
      bills.push(alloc.billNumber);
    }

    billsByPayment.set(alloc.settlementId, bills);

    const divs = divisionsByPayment.get(alloc.settlementId) ?? [];

    if (!divs.includes(alloc.unitName)) {
      divs.push(alloc.unitName);
    }

    divisionsByPayment.set(alloc.settlementId, divs);

    if (!modeByPayment.has(alloc.settlementId)) {
      modeByPayment.set(alloc.settlementId, alloc.allocationMode);
    }

    const list = allocationsByPayment.get(alloc.settlementId) ?? [];

    list.push({
      billNumber: alloc.billNumber,
      unitName: alloc.unitName,
      allocated: hideCost ? 0 : minorToNumber(alloc.allocatedMinor),
    });
    allocationsByPayment.set(alloc.settlementId, list);
  }

  return { bankById, billsByPayment, divisionsByPayment, modeByPayment, allocationsByPayment };
}

export function mapPurchasePaymentRow(
  p: {
    id: string; docType: string; status: string; voucherNo: string; supplierId: string; paymentDate: string;
    bankAccountId: string; paymentMode: string; reference: string | null; notes: string | null;
    currencyCode: string; exchangeRate: string; cashAmountTxnMinor: bigint; cashAmountMinor: bigint;
    realizedFxGainLossMinor: bigint; whtAmountMinor: bigint; totalSettledMinor: bigint; unallocatedMinor: bigint;
  },
  ctx: {
    supNameById: Map<string, string>;
    payMeta: PurchasePaymentsMeta;
    digits: (currency: string) => number;
    money: (value: bigint, decimals?: number) => number;
  }
) {
  const ccyDigits = ctx.digits(p.currencyCode);

  return {
    id: p.id, docType: p.docType, status: p.status, voucherNo: p.voucherNo, supplierId: p.supplierId,
    supplierName: ctx.supNameById.get(p.supplierId) ?? 'Supplier', paymentDate: p.paymentDate,
    bankName: ctx.payMeta.bankById.get(p.bankAccountId) ?? '—',
    paymentMode: p.paymentMode, allocationMode: ctx.payMeta.modeByPayment.get(p.id) ?? 'pro_rata',
    allocatedBills: ctx.payMeta.billsByPayment.get(p.id) ?? [], divisions: ctx.payMeta.divisionsByPayment.get(p.id) ?? [],
    allocations: ctx.payMeta.allocationsByPayment.get(p.id) ?? [],
    reference: p.reference ?? '', notes: p.notes ?? '',
    currencyCode: p.currencyCode, exchangeRate: Number(p.exchangeRate),
    cashAmountTxn: ctx.money(p.cashAmountTxnMinor || p.cashAmountMinor, ccyDigits),
    realizedFxGainLoss: ctx.money(p.realizedFxGainLossMinor), cashAmount: ctx.money(p.cashAmountMinor),
    whtAmount: ctx.money(p.whtAmountMinor), totalSettled: ctx.money(p.totalSettledMinor), unallocated: ctx.money(p.unallocatedMinor),
  };
}
